package com.lokdin.audio

import android.content.Context
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper

data class ActiveAudioRoute(
    val routeType: String,              // "usb" | "bluetooth" | "wired" | "speaker"
    val deviceName: String,
    val deviceId: String,               // Stable key for per-device EQ auto-switching
    val supportedSampleRates: List<Int> // Hardware-supported rates (e.g. 44100, 48000, 96000, 192000)
)

class LokdinDeviceRouter(
    context: Context,
    private val onExternalConnected: () -> Unit
) {
    private val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    private var registered = false

    @Volatile var resumeOnWired: Boolean = false
    @Volatile var resumeOnBluetooth: Boolean = false
    @Volatile var resumeOnUsb: Boolean = false

    private val callback = object : AudioDeviceCallback() {
        override fun onAudioDevicesAdded(addedDevices: Array<out AudioDeviceInfo>) {
            for (d in addedDevices) {
                if (!d.isSink) continue
                when {
                    isUsb(d.type) && resumeOnUsb -> onExternalConnected()
                    isBluetooth(d.type) && resumeOnBluetooth -> onExternalConnected()
                    isWired(d.type) && resumeOnWired -> onExternalConnected()
                }
            }
        }
    }

    fun startListening() {
        if (registered) return
        audioManager.registerAudioDeviceCallback(callback, Handler(Looper.getMainLooper()))
        registered = true
    }

    fun stopListening() {
        if (!registered) return
        audioManager.unregisterAudioDeviceCallback(callback)
        registered = false
    }

    fun getActiveRoute(): ActiveAudioRoute {
        val outputs = audioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS)

        outputs.firstOrNull { isUsb(it.type) }?.let { d ->
            return buildRoute("usb", d, "USB DAC")
        }
        outputs.firstOrNull { isBluetooth(it.type) }?.let { d ->
            return buildRoute("bluetooth", d, "Bluetooth Audio")
        }
        outputs.firstOrNull { isWired(it.type) }?.let { d ->
            return buildRoute("wired", d, "Wired Headphones")
        }

        val speaker = outputs.firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }
        return if (speaker != null) {
            buildRoute("speaker", speaker, "Phone Speaker")
        } else {
            ActiveAudioRoute("speaker", "Phone Speaker", "speaker:default", listOf(48000))
        }
    }

    private fun buildRoute(routeType: String, device: AudioDeviceInfo, fallbackName: String): ActiveAudioRoute {
        val name = device.productName?.toString().orEmpty().ifBlank { fallbackName }
        val addr = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            device.address.orEmpty()
        } else {
            ""
        }
        val stableId = "$routeType:${addr.ifBlank { name }}".lowercase()
        val rates = device.sampleRates
            ?.filter { it > 0 }
            ?.distinct()
            ?.sorted()
            ?.ifEmpty { listOf(48000) }
            ?: listOf(48000)

        return ActiveAudioRoute(
            routeType = routeType,
            deviceName = name,
            deviceId = stableId,
            supportedSampleRates = rates
        )
    }

    private fun isUsb(type: Int): Boolean =
        type == AudioDeviceInfo.TYPE_USB_DEVICE ||
        type == AudioDeviceInfo.TYPE_USB_HEADSET ||
        type == AudioDeviceInfo.TYPE_USB_ACCESSORY

    private fun isBluetooth(type: Int): Boolean =
        type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP ||
        (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && type == AudioDeviceInfo.TYPE_BLE_HEADSET)

    private fun isWired(type: Int): Boolean =
        type == AudioDeviceInfo.TYPE_WIRED_HEADSET ||
        type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES
}