package com.lokdin.audio

import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor.AudioFormat
import androidx.media3.common.audio.BaseAudioProcessor
import androidx.media3.common.util.UnstableApi
import java.nio.ByteBuffer

@OptIn(UnstableApi::class)
class LokdinOboeAudioProcessor : BaseAudioProcessor() {

    @Volatile var sourceSampleRateHz: Int = 44100
        private set
    @Volatile var sourceBitDepth: Int = 16
        private set

    // User-configurable output engine options (0=Auto, 1=AAudio, 2=OpenSL ES)
    @Volatile var preferredAudioApi: Int = 0
    @Volatile var preferredExclusive: Boolean = false
    @Volatile var bufferBurstMultiplier: Int = 2

    private var floatScratch = FloatArray(4096)

    fun restartOutputStream() {
        LokdinNativeBridge.nativeStartWithOptions(
            sourceSampleRateHz,
            preferredAudioApi,
            preferredExclusive,
            bufferBurstMultiplier
        )
    }

    override fun onConfigure(inputAudioFormat: AudioFormat): AudioFormat {
        sourceSampleRateHz = inputAudioFormat.sampleRate
        sourceBitDepth = when (inputAudioFormat.encoding) {
            C.ENCODING_PCM_FLOAT -> 32
            C.ENCODING_PCM_24BIT -> 24
            C.ENCODING_PCM_32BIT -> 32
            else -> 16
        }

        LokdinNativeBridge.nativeStartWithOptions(
            inputAudioFormat.sampleRate,
            preferredAudioApi,
            preferredExclusive,
            bufferBurstMultiplier
        )
        return inputAudioFormat
    }

    override fun queueInput(inputBuffer: ByteBuffer) {
        val remaining = inputBuffer.remaining()
        if (remaining == 0) return

        val channels = inputAudioFormat.channelCount
        val encoding = inputAudioFormat.encoding

        when (encoding) {
            C.ENCODING_PCM_16BIT -> {
                val sampleCount = remaining / 2
                val stereoSamples = if (channels == 1) sampleCount * 2 else sampleCount
                ensureScratch(stereoSamples)
                var outIdx = 0
                for (i in 0 until sampleCount) {
                    val f = inputBuffer.short.toFloat() / 32768.0f
                    if (channels == 1) {
                        floatScratch[outIdx++] = f
                        floatScratch[outIdx++] = f
                    } else if (i % channels < 2) {
                        floatScratch[outIdx++] = f
                    }
                }
                LokdinNativeBridge.nativePushPcm(floatScratch, outIdx)
            }
            C.ENCODING_PCM_FLOAT -> {
                val sampleCount = remaining / 4
                val stereoSamples = if (channels == 1) sampleCount * 2 else sampleCount
                ensureScratch(stereoSamples)
                var outIdx = 0
                for (i in 0 until sampleCount) {
                    val f = inputBuffer.float
                    if (channels == 1) {
                        floatScratch[outIdx++] = f
                        floatScratch[outIdx++] = f
                    } else if (i % channels < 2) {
                        floatScratch[outIdx++] = f
                    }
                }
                LokdinNativeBridge.nativePushPcm(floatScratch, outIdx)
            }
            C.ENCODING_PCM_24BIT -> {
                val sampleCount = remaining / 3
                val stereoSamples = if (channels == 1) sampleCount * 2 else sampleCount
                ensureScratch(stereoSamples)
                var outIdx = 0
                for (i in 0 until sampleCount) {
                    val b0 = inputBuffer.get().toInt() and 0xFF
                    val b1 = inputBuffer.get().toInt() and 0xFF
                    val b2 = inputBuffer.get().toInt() // signed MSB
                    val pcm24 = (b2 shl 16) or (b1 shl 8) or b0
                    val f = pcm24.toFloat() / 8388608.0f
                    if (channels == 1) {
                        floatScratch[outIdx++] = f
                        floatScratch[outIdx++] = f
                    } else if (i % channels < 2) {
                        floatScratch[outIdx++] = f
                    }
                }
                LokdinNativeBridge.nativePushPcm(floatScratch, outIdx)
            }
            C.ENCODING_PCM_32BIT -> {
                val sampleCount = remaining / 4
                val stereoSamples = if (channels == 1) sampleCount * 2 else sampleCount
                ensureScratch(stereoSamples)
                var outIdx = 0
                for (i in 0 until sampleCount) {
                    val f = inputBuffer.int.toFloat() / 2147483648.0f
                    if (channels == 1) {
                        floatScratch[outIdx++] = f
                        floatScratch[outIdx++] = f
                    } else if (i % channels < 2) {
                        floatScratch[outIdx++] = f
                    }
                }
                LokdinNativeBridge.nativePushPcm(floatScratch, outIdx)
            }
            else -> {
                inputBuffer.position(inputBuffer.limit())
            }
        }

        // Output silence downstream so Media3 keeps clock, gapless stitching, and seeking accurate
        val outBuf = replaceOutputBuffer(remaining)
        for (i in 0 until remaining) {
            outBuf.put(0.toByte())
        }
        outBuf.flip()
    }

    override fun onFlush() {
        LokdinNativeBridge.nativeClearBuffer()
    }

    override fun onReset() {
        LokdinNativeBridge.nativeClearBuffer()
    }

    private fun ensureScratch(size: Int) {
        if (floatScratch.size < size) {
            floatScratch = FloatArray(size)
        }
    }
}