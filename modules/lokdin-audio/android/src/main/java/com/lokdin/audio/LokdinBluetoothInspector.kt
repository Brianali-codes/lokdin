package com.lokdin.audio

import android.bluetooth.BluetoothA2dp
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.content.Context
import android.media.AudioDeviceInfo
import android.media.AudioFormat
import android.media.AudioManager
import android.os.Build

object LokdinBluetoothInspector {

    @Volatile private var a2dpProxy: BluetoothA2dp? = null
    @Volatile private var initialized = false

    fun init(context: Context) {
        if (initialized) return
        initialized = true
        runCatching {
            val btManager = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
            val adapter = btManager?.adapter ?: return
            adapter.getProfileProxy(
                context.applicationContext,
                object : BluetoothProfile.ServiceListener {
                    override fun onServiceConnected(profile: Int, proxy: BluetoothProfile?) {
                        if (profile == BluetoothProfile.A2DP && proxy is BluetoothA2dp) {
                            a2dpProxy = proxy
                        }
                    }

                    override fun onServiceDisconnected(profile: Int) {
                        if (profile == BluetoothProfile.A2DP) {
                            a2dpProxy = null
                        }
                    }
                },
                BluetoothProfile.A2DP
            )
        }
    }

    fun getCodecSnapshot(context: Context): Map<String, Any?> {
        init(context)

        val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        val outputs = audioManager?.getDevices(AudioManager.GET_DEVICES_OUTPUTS).orEmpty()
        val btDevice = outputs.firstOrNull {
            it.type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP ||
                (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                    it.type == AudioDeviceInfo.TYPE_BLE_HEADSET)
        }

        val supportedEncodings = btDevice?.encodings?.map { encodingToName(it) }?.distinct().orEmpty()
        val supportedRates = btDevice?.sampleRates?.filter { it > 0 }?.distinct()?.sorted().orEmpty()

        var codecName = if (btDevice != null) "A2DP Active" else "Not Connected"
        var sampleRateHz = supportedRates.maxOrNull() ?: 48000
        var bitsPerSample = 16
        var channelMode = "Stereo"

        // Safe reflection to read Android BluetoothCodecStatus (avoids @hide SDK compile failures)
        runCatching {
            val proxy = a2dpProxy ?: return@runCatching
            val getActive = proxy.javaClass.getMethod("getActiveDevice")
            val activeBt = getActive.invoke(proxy) ?: return@runCatching

            val getStatus = proxy.javaClass.getMethod("getCodecStatus", activeBt.javaClass)
            val status = getStatus.invoke(proxy, activeBt) ?: return@runCatching

            val getConfig = status.javaClass.getMethod("getCodecConfig")
            val config = getConfig.invoke(status) ?: return@runCatching

            val codecType = config.javaClass.getMethod("getCodecType").invoke(config) as? Int ?: -1
            codecName = when (codecType) {
                0 -> "SBC"
                1 -> "AAC"
                2 -> "aptX"
                3 -> "aptX HD"
                4 -> "LDAC"
                5 -> "LC3 (LE Audio)"
                6 -> "Opus"
                else -> "BT Codec #$codecType"
            }

            val rateMask = config.javaClass.getMethod("getSampleRate").invoke(config) as? Int ?: 0
            sampleRateHz = when {
                (rateMask and 0x20) != 0 -> 192000
                (rateMask and 0x10) != 0 -> 176400
                (rateMask and 0x08) != 0 -> 96000
                (rateMask and 0x04) != 0 -> 88200
                (rateMask and 0x02) != 0 -> 48000
                (rateMask and 0x01) != 0 -> 44100
                else -> sampleRateHz
            }

            val bitsMask = config.javaClass.getMethod("getBitsPerSample").invoke(config) as? Int ?: 0
            bitsPerSample = when {
                (bitsMask and 0x04) != 0 -> 32
                (bitsMask and 0x02) != 0 -> 24
                else -> 16
            }

            val chMask = config.javaClass.getMethod("getChannelMode").invoke(config) as? Int ?: 0
            channelMode = if (chMask == 1) "Mono" else "Stereo"
        }

        return mapOf(
            "connected" to (btDevice != null),
            "deviceName" to (btDevice?.productName?.toString().orEmpty().ifBlank { "None" }),
            "codecName" to codecName,
            "sampleRateHz" to sampleRateHz,
            "bitsPerSample" to bitsPerSample,
            "channelMode" to channelMode,
            "supportedEncodings" to supportedEncodings,
            "supportedSampleRates" to supportedRates
        )
    }

    private fun encodingToName(enc: Int): String = when (enc) {
        AudioFormat.ENCODING_PCM_16BIT -> "PCM 16-bit"
        AudioFormat.ENCODING_PCM_24BIT_PACKED -> "PCM 24-bit"
        AudioFormat.ENCODING_PCM_32BIT -> "PCM 32-bit"
        AudioFormat.ENCODING_PCM_FLOAT -> "PCM Float"
        AudioFormat.ENCODING_MP3 -> "MP3"
        AudioFormat.ENCODING_AAC_LC -> "AAC-LC"
        AudioFormat.ENCODING_OPUS -> "Opus"
        else -> "Format #$enc"
    }
}