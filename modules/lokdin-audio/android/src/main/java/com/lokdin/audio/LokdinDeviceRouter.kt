package com.lokdin.audio

import android.content.Context
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper

data class ActiveAudioRoute(
    val routeType: String,   // "usb" | "bluetooth" | "wired" | "speaker"
    val deviceName: String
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

        outputs.firstOrNull { isUsb(it.type) }?.let {
            return ActiveAudioRoute("usb", it.productName?.toString().orEmpty().ifBlank { "USB DAC" })
        }
        outputs.firstOrNull { isBluetooth(it.type) }?.let {
            return ActiveAudioRoute("bluetooth", it.productName?.toString().orEmpty().ifBlank { "Bluetooth Audio" })
        }
        outputs.firstOrNull { isWired(it.type) }?.let {
            return ActiveAudioRoute("wired", it.productName?.toString().orEmpty().ifBlank { "Wired Headphones" })
        }

        val speaker = outputs.firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }
        return ActiveAudioRoute("speaker", speaker?.productName?.toString().orEmpty().ifBlank { "Phone Speaker" })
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