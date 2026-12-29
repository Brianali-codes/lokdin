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

    // Gain & Transport
    external fun nativeSetPreampDb(db: Float)
    external fun nativeSetReplayGainDb(db: Float)
    external fun nativeSetHeadroomDb(db: Float)
    external fun nativeSetLimiter(enabled: Boolean)
    external fun nativeSetTestTone(enabled: Boolean)
    external fun nativeSetMutedFade(muted: Boolean)
    external fun nativeSetFadeRamp(targetGain: Float, durationMs: Float, curveType: Int)
    external fun nativeSetSoftwareVolume(linearGain: Float)

    // 64-Band EQ (LR / L / R / Mid / Side) & Tone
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

    // Spatial & Reverb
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

    // Block 1 Advanced DSP
    external fun nativeSetSubBassSynth(drive: Float, subMix: Float, cutoffHz: Float)
    external fun nativeSetAnalogColor(tubeDrive: Float, tapeDrive: Float, exciterMix: Float)
    external fun nativeSetMultibandComp(
        lowThreshDb: Float,
        midThreshDb: Float,
        highThreshDb: Float,
        ratio: Float,
        makeupDb: Float,
        mix: Float
    )
    external fun nativeSetSpatialFx(
        crossfeedAmount: Float,
        haasMs: Float,
        invertL: Boolean,
        invertR: Boolean
    )
    external fun nativeSetLoudness(amount: Float)
    external fun nativeSetOutputHygiene(dcBlocker: Boolean, dither: Boolean)
    external fun nativeSetDspBypass(bypass: Boolean, loudnessMatched: Boolean)

    // Telemetry & Ring Buffer
    external fun nativeGetSampleRate(): Int
    external fun nativeGetAudioApi(): Int
    external fun nativeGetPeakAndOverload(): FloatArray
    external fun nativeGetVisualizerSamples(): FloatArray
    external fun nativePushPcm(pcm: FloatArray, length: Int)
    external fun nativeClearBuffer()
}