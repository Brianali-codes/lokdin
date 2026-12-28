package com.lokdin.audio

import android.content.Intent
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.CompletableFuture

class LokdinAudioModule : Module() {
    override fun definition() = ModuleDefinition {
        Name("LokdinAudio")

        AsyncFunction("loadTrack") { uri: String ->
            val ctx = appContext.reactContext ?: return@AsyncFunction
            ctx.startService(Intent(ctx, LokdinPlaybackService::class.java))
            LokdinPlaybackService.loadUri(ctx, uri)
        }

        AsyncFunction("play") {
            val ctx = appContext.reactContext ?: return@AsyncFunction
            LokdinPlaybackService.play(ctx)
        }

        AsyncFunction("pause") {
            val ctx = appContext.reactContext ?: return@AsyncFunction
            LokdinPlaybackService.pause(ctx)
        }

        AsyncFunction("seekTo") { positionMs: Double ->
            val ctx = appContext.reactContext ?: return@AsyncFunction
            LokdinPlaybackService.seekTo(ctx, positionMs.toLong())
        }

        AsyncFunction("getPlaybackSnapshot") {
            val ctx = appContext.reactContext ?: return@AsyncFunction mapOf(
                "isPlaying" to false, "positionMs" to 0.0, "durationMs" to 0.0
            )
            val future = CompletableFuture>()
            LokdinPlaybackService.runOnMain {
                val p = LokdinPlaybackService.getOrCreatePlayer(ctx)
                future.complete(
                    mapOf(
                        "isPlaying" to p.isPlaying,
                        "positionMs" to p.currentPosition.toDouble(),
                        "durationMs" to maxOf(0L, p.duration).toDouble()
                    )
                )
            }
            future.get()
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