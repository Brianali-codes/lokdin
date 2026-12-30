package com.lokdin.audio

import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor.AudioFormat
import androidx.media3.common.audio.BaseAudioProcessor
import androidx.media3.common.util.UnstableApi
import java.nio.ByteBuffer

@OptIn(UnstableApi::class)
class LokdinOboeAudioProcessor(
    private val isCrossfadeDeck: Boolean = false
) : BaseAudioProcessor() {

    @Volatile var sourceSampleRateHz: Int = 44100
        private set
    @Volatile var sourceBitDepth: Int = 16
        private set

    @Volatile var preferredAudioApi: Int = 0
    @Volatile var preferredExclusive: Boolean = false
    @Volatile var bufferBurstMultiplier: Int = 2
    @Volatile var hiResRateMatch: Boolean = true

    private var floatScratch = FloatArray(8192)

    fun restartOutputStream() {
        if (isCrossfadeDeck) return
        val targetRate = if (hiResRateMatch) sourceSampleRateHz else 0
        LokdinNativeBridge.nativeStartWithOptions(
            targetRate,
            preferredAudioApi,
            preferredExclusive,
            bufferBurstMultiplier
        )
    }

    override fun onConfigure(inputAudioFormat: AudioFormat): AudioFormat {
        if (!isCrossfadeDeck) {
            sourceSampleRateHz = inputAudioFormat.sampleRate
            sourceBitDepth = when (inputAudioFormat.encoding) {
                C.ENCODING_PCM_FLOAT -> 32
                C.ENCODING_PCM_24BIT -> 24
                C.ENCODING_PCM_32BIT -> 32
                else -> 16
            }
            restartOutputStream()
        }
        return inputAudioFormat
    }

    private fun pushPcm(samples: FloatArray, count: Int) {
        if (isCrossfadeDeck) {
            LokdinNativeBridge.nativePushCrossfadePcm(samples, count)
        } else {
            LokdinNativeBridge.nativePushPcm(samples, count)
        }
    }

    override fun queueInput(inputBuffer: ByteBuffer) {
        val remaining = inputBuffer.remaining()
        if (remaining == 0) return

        val channels = maxOf(1, inputAudioFormat.channelCount)
        val encoding = inputAudioFormat.encoding

        when (encoding) {
            C.ENCODING_PCM_16BIT -> {
                val sampleCount = remaining / 2
                val stereoSamples = if (channels == 1) sampleCount * 2 else (sampleCount / channels) * 2
                ensureScratch(stereoSamples)
                var outIdx = 0
                for (i in 0 until sampleCount) {
                    val f = inputBuffer.short.toFloat() / 32768.0f
                    val ch = i % channels
                    if (channels == 1) {
                        floatScratch[outIdx++] = f
                        floatScratch[outIdx++] = f
                    } else if (ch < 2) {
                        floatScratch[outIdx++] = f
                    }
                }
                pushPcm(floatScratch, outIdx)
            }
            C.ENCODING_PCM_24BIT -> {
                val sampleCount = remaining / 3
                val stereoSamples = if (channels == 1) sampleCount * 2 else (sampleCount / channels) * 2
                ensureScratch(stereoSamples)
                var outIdx = 0
                for (i in 0 until sampleCount) {
                    val b0 = inputBuffer.get().toInt() and 0xFF
                    val b1 = inputBuffer.get().toInt() and 0xFF
                    val b2 = inputBuffer.get().toInt()
                    val pcm24 = (b2 shl 16) or (b1 shl 8) or b0
                    val f = pcm24.toFloat() / 8388608.0f
                    val ch = i % channels
                    if (channels == 1) {
                        floatScratch[outIdx++] = f
                        floatScratch[outIdx++] = f
                    } else if (ch < 2) {
                        floatScratch[outIdx++] = f
                    }
                }
                pushPcm(floatScratch, outIdx)
            }
            C.ENCODING_PCM_32BIT -> {
                val sampleCount = remaining / 4
                val stereoSamples = if (channels == 1) sampleCount * 2 else (sampleCount / channels) * 2
                ensureScratch(stereoSamples)
                var outIdx = 0
                for (i in 0 until sampleCount) {
                    val f = inputBuffer.int.toFloat() / 2147483648.0f
                    val ch = i % channels
                    if (channels == 1) {
                        floatScratch[outIdx++] = f
                        floatScratch[outIdx++] = f
                    } else if (ch < 2) {
                        floatScratch[outIdx++] = f
                    }
                }
                pushPcm(floatScratch, outIdx)
            }
            C.ENCODING_PCM_FLOAT -> {
                val sampleCount = remaining / 4
                val stereoSamples = if (channels == 1) sampleCount * 2 else (sampleCount / channels) * 2
                ensureScratch(stereoSamples)
                var outIdx = 0
                for (i in 0 until sampleCount) {
                    val f = inputBuffer.float
                    val ch = i % channels
                    if (channels == 1) {
                        floatScratch[outIdx++] = f
                        floatScratch[outIdx++] = f
                    } else if (ch < 2) {
                        floatScratch[outIdx++] = f
                    }
                }
                pushPcm(floatScratch, outIdx)
            }
            else -> inputBuffer.position(inputBuffer.limit())
        }

        val outBuf = replaceOutputBuffer(remaining)
        for (i in 0 until remaining) {
            outBuf.put(0.toByte())
        }
        outBuf.flip()
    }

    override fun onFlush() {
        if (isCrossfadeDeck) LokdinNativeBridge.nativeClearCrossfadeBuffer()
        else LokdinNativeBridge.nativeClearBuffer()
    }

    override fun onReset() {
        if (isCrossfadeDeck) LokdinNativeBridge.nativeClearCrossfadeBuffer()
        else LokdinNativeBridge.nativeClearBuffer()
    }

    private fun ensureScratch(size: Int) {
        if (floatScratch.size < size) {
            floatScratch = FloatArray(size)
        }
    }
}