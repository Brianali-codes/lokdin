package com.lokdin.audio

object LokdinNativeBridge {
    init {
        System.loadLibrary("lokdin_audio")
    }

    external fun nativeStart(sampleRate: Int): Boolean
    external fun nativeStartWithOptions(
        sampleRate: Int,
        audioApi: Int,
        exclusive: Boolean,
        bufferBurstMultiplier: Int
    ): Boolean
    external fun nativeStop()

    external fun nativeSetPreampDb(db: Float)
    external fun nativeSetReplayGainDb(db: Float)
    external fun nativeSetHeadroomDb(db: Float)
    external fun nativeSetLimiter(enabled: Boolean)
    external fun nativeSetTestTone(enabled: Boolean)
    external fun nativeSetMutedFade(muted: Boolean)

    external fun nativeUpdateBand(
        index: Int,
        type: Int,
        freqHz: Double,
        gainDb: Double,
        q: Double,
        enabled: Boolean,
        channel: Int
    )
    external fun nativeSetToneBass(freqHz: Double, gainDb: Double, q: Double, enabled: Boolean)
    external fun nativeSetToneTreble(freqHz: Double, gainDb: Double, q: Double, enabled: Boolean)

    external fun nativeSetStereoX(width: Float)
    external fun nativeSetMono(enabled: Boolean)
    external fun nativeSetBalance(balance: Float)
    external fun nativeSetReverb(
        enabled: Boolean,
        roomSize: Float,
        damping: Float,
        wetMix: Float,
        width: Float
    )

    external fun nativeGetSampleRate(): Int
    external fun nativeGetAudioApi(): Int
    external fun nativeGetPeakAndOverload(): FloatArray
    external fun nativeGetVisualizerSamples(): FloatArray

    external fun nativePushPcm(pcm: FloatArray, length: Int)
    external fun nativeClearBuffer()
}