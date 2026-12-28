package com.lokdin.audio

object LokdinNativeBridge {
    init {
        System.loadLibrary("lokdin_audio")
    }

    external fun nativeStart(sampleRate: Int): Boolean
    external fun nativeStop()
    external fun nativeSetPreampDb(db: Float)
    external fun nativeSetLimiter(enabled: Boolean)
    external fun nativeSetTestTone(enabled: Boolean)
    external fun nativeUpdateBand(
        index: Int,
        type: Int,
        freqHz: Double,
        gainDb: Double,
        q: Double,
        enabled: Boolean,
        channel: Int
    )
    external fun nativeGetSampleRate(): Int
    external fun nativePushPcm(pcm: FloatArray, length: Int)
    external fun nativeClearBuffer()
}