package com.lokdin.audio

import android.content.Intent
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class LokdinAudioModule : Module() {
    override fun definition() = ModuleDefinition {
        Name("LokdinAudio")

        AsyncFunction("loadTrack") { uri: String ->
            val ctx = appContext.reactContext
            if (ctx != null) {
                ctx.startService(Intent(ctx, LokdinPlaybackService::class.java))
                LokdinPlaybackService.loadUri(ctx, uri)
            }
        }

        AsyncFunction("play") {
            val ctx = appContext.reactContext
            if (ctx != null) {
                LokdinPlaybackService.play(ctx)
            }
        }

        AsyncFunction("pause") {
            val ctx = appContext.reactContext
            if (ctx != null) {
                LokdinPlaybackService.pause(ctx)
            }
        }

        AsyncFunction("seekTo") { positionMs: Double ->
            val ctx = appContext.reactContext
            if (ctx != null) {
                LokdinPlaybackService.seekTo(ctx, positionMs.toLong())
            }
        }

        AsyncFunction("getPlaybackSnapshot") { promise: Promise ->
            val ctx = appContext.reactContext
            if (ctx == null) {
                promise.resolve(
                    mapOf(
                        "isPlaying" to false,
                        "positionMs" to 0.0,
                        "durationMs" to 0.0
                    )
                )
            } else {
                LokdinPlaybackService.runOnMain {
                    val p = LokdinPlaybackService.getOrCreatePlayer(ctx)
                    promise.resolve(
                        mapOf(
                            "isPlaying" to p.isPlaying,
                            "positionMs" to p.currentPosition.toDouble(),
                            "durationMs" to maxOf(0L, p.duration).toDouble()
                        )
                    )
                }
            }
        }

        AsyncFunction("getAudioInfoSnapshot") {
            val srcRate = LokdinPlaybackService.oboeProcessor.sourceSampleRateHz
            val srcDepth = LokdinPlaybackService.oboeProcessor.sourceBitDepth
            val outRate = LokdinNativeBridge.nativeGetSampleRate()
            mapOf(
                "sourceSampleRateHz" to srcRate,
                "sourceBitDepth" to srcDepth,
                "outputSampleRateHz" to outRate,
                "outputBitDepth" to 32,
                "isResampled" to (srcRate != outRate)
            )
        }

        AsyncFunction("startEngine") { sampleRate: Int ->
            LokdinNativeBridge.nativeStart(sampleRate)
        }

        AsyncFunction("stopEngine") {
            LokdinNativeBridge.nativeStop()
        }

        AsyncFunction("setPreampDb") { db: Double ->
            LokdinNativeBridge.nativeSetPreampDb(db.toFloat())
        }

        AsyncFunction("setLimiterEnabled") { enabled: Boolean ->
            LokdinNativeBridge.nativeSetLimiter(enabled)
        }

        AsyncFunction("setTestToneEnabled") { enabled: Boolean ->
            LokdinNativeBridge.nativeSetTestTone(enabled)
        }

        AsyncFunction("updateBand") { index: Int, type: Int, freqHz: Double, gainDb: Double, q: Double, enabled: Boolean, channel: Int ->
            LokdinNativeBridge.nativeUpdateBand(index, type, freqHz, gainDb, q, enabled, channel)
        }
    }
}