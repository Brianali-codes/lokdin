package com.lokdin.audio

import android.content.Intent
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

class LokdinAudioModule : Module() {
    override fun definition() = ModuleDefinition {
        Name("LokdinAudio")

        // --- Transport & Gapless Queue ---
        AsyncFunction("loadTrack") { uri: String ->
            val ctx = appContext.reactContext
            if (ctx != null) {
                ctx.startService(Intent(ctx, LokdinPlaybackService::class.java))
                LokdinPlaybackService.loadUri(ctx, uri)
            }
        }

        AsyncFunction("setQueue") { uris: List<String>, startIndex: Int ->
            val ctx = appContext.reactContext
            if (ctx != null) {
                ctx.startService(Intent(ctx, LokdinPlaybackService::class.java))
                LokdinPlaybackService.setQueue(ctx, uris, startIndex)
            }
        }

        AsyncFunction("play") {
            val ctx = appContext.reactContext
            if (ctx != null) LokdinPlaybackService.play(ctx)
        }

        AsyncFunction("pause") {
            val ctx = appContext.reactContext
            if (ctx != null) LokdinPlaybackService.pause(ctx)
        }

        AsyncFunction("seekTo") { positionMs: Double ->
            val ctx = appContext.reactContext
            if (ctx != null) LokdinPlaybackService.seekTo(ctx, positionMs.toLong())
        }

        AsyncFunction("skipNext") {
            val ctx = appContext.reactContext
            if (ctx != null) LokdinPlaybackService.skipNext(ctx)
        }

        AsyncFunction("skipPrevious") {
            val ctx = appContext.reactContext
            if (ctx != null) LokdinPlaybackService.skipPrevious(ctx)
        }

        AsyncFunction("setPlaybackSpeed") { speed: Double, pitch: Double ->
            val ctx = appContext.reactContext
            if (ctx != null) LokdinPlaybackService.setPlaybackSpeed(ctx, speed.toFloat(), pitch.toFloat())
        }

        AsyncFunction("setRepeatMode") { mode: Int ->
            val ctx = appContext.reactContext
            if (ctx != null) LokdinPlaybackService.setRepeatMode(ctx, mode)
        }

        // --- Hardware Output, Audio Focus & Resume on Connect ---
        AsyncFunction("setOutputOptions") { audioApi: Int, exclusive: Boolean, bufferBurstMultiplier: Int ->
            LokdinPlaybackService.oboeProcessor.preferredAudioApi = audioApi
            LokdinPlaybackService.oboeProcessor.preferredExclusive = exclusive
            LokdinPlaybackService.oboeProcessor.bufferBurstMultiplier = bufferBurstMultiplier
            LokdinPlaybackService.oboeProcessor.restartOutputStream()
        }

        AsyncFunction("setAudioFocusEnabled") { enabled: Boolean ->
            val ctx = appContext.reactContext
            if (ctx != null) LokdinPlaybackService.setAudioFocusHandling(ctx, enabled)
        }

        AsyncFunction("setResumeOnConnect") { wired: Boolean, bluetooth: Boolean, usb: Boolean ->
            val ctx = appContext.reactContext
            if (ctx != null) {
                val router = LokdinPlaybackService.getOrCreateRouter(ctx)
                router.resumeOnWired = wired
                router.resumeOnBluetooth = bluetooth
                router.resumeOnUsb = usb
                router.startListening()
            }
        }

        // --- Snapshots & Honest Audio Info Telemetry ---
        AsyncFunction("getPlaybackSnapshot") { promise: Promise ->
            val ctx = appContext.reactContext
            if (ctx == null) {
                promise.resolve(
                    mapOf("isPlaying" to false, "positionMs" to 0.0, "durationMs" to 0.0, "currentIndex" to 0)
                )
            } else {
                LokdinPlaybackService.runOnMain {
                    val p = LokdinPlaybackService.getOrCreatePlayer(ctx)
                    promise.resolve(
                        mapOf(
                            "isPlaying" to p.isPlaying,
                            "positionMs" to p.currentPosition.toDouble(),
                            "durationMs" to maxOf(0L, p.duration).toDouble(),
                            "currentIndex" to p.currentMediaItemIndex
                        )
                    )
                }
            }
        }

        AsyncFunction("getAudioInfoSnapshot") {
            val ctx = appContext.reactContext
            val route = if (ctx != null) {
                LokdinPlaybackService.getOrCreateRouter(ctx).getActiveRoute()
            } else {
                ActiveAudioRoute("speaker", "Phone Speaker")
            }
            val srcRate = LokdinPlaybackService.oboeProcessor.sourceSampleRateHz
            val srcDepth = LokdinPlaybackService.oboeProcessor.sourceBitDepth
            val outRate = LokdinNativeBridge.nativeGetSampleRate()
            val apiCode = LokdinNativeBridge.nativeGetAudioApi()
            val apiName = when (apiCode) {
                1 -> "AAudio"
                2 -> "OpenSL ES"
                else -> "Oboe Auto"
            }

            mapOf(
                "sourceSampleRateHz" to srcRate,
                "sourceBitDepth" to srcDepth,
                "outputSampleRateHz" to outRate,
                "outputBitDepth" to 32,
                "outputRoute" to route.routeType,
                "deviceName" to route.deviceName,
                "audioApi" to apiName,
                "isResampled" to (srcRate != outRate)
            )
        }

        AsyncFunction("getPeakAndOverload") {
            val vals = LokdinNativeBridge.nativeGetPeakAndOverload()
            mapOf(
                "peakL" to (vals.getOrNull(0)?.toDouble() ?: 0.0),
                "peakR" to (vals.getOrNull(1)?.toDouble() ?: 0.0),
                "overloaded" to ((vals.getOrNull(2) ?: 0f) > 0.5f)
            )
        }

        AsyncFunction("getVisualizerSamples") {
            LokdinNativeBridge.nativeGetVisualizerSamples().map { it.toDouble() }
        }

        // --- 64-Bit C++ DSP Controls ---
        AsyncFunction("startEngine") { sampleRate: Int ->
            LokdinNativeBridge.nativeStart(sampleRate)
        }

        AsyncFunction("stopEngine") {
            LokdinNativeBridge.nativeStop()
        }

        AsyncFunction("setPreampDb") { db: Double ->
            LokdinNativeBridge.nativeSetPreampDb(db.toFloat())
        }

        AsyncFunction("setReplayGainDb") { db: Double ->
            LokdinNativeBridge.nativeSetReplayGainDb(db.toFloat())
        }

        AsyncFunction("setHeadroomDb") { db: Double ->
            LokdinNativeBridge.nativeSetHeadroomDb(db.toFloat())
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

        AsyncFunction("setToneBass") { freqHz: Double, gainDb: Double, q: Double, enabled: Boolean ->
            LokdinNativeBridge.nativeSetToneBass(freqHz, gainDb, q, enabled)
        }

        AsyncFunction("setToneTreble") { freqHz: Double, gainDb: Double, q: Double, enabled: Boolean ->
            LokdinNativeBridge.nativeSetToneTreble(freqHz, gainDb, q, enabled)
        }

        AsyncFunction("setStereoX") { width: Double ->
            LokdinNativeBridge.nativeSetStereoX(width.toFloat())
        }

        AsyncFunction("setMono") { enabled: Boolean ->
            LokdinNativeBridge.nativeSetMono(enabled)
        }

        AsyncFunction("setBalance") { balance: Double ->
            LokdinNativeBridge.nativeSetBalance(balance.toFloat())
        }

        AsyncFunction("setReverb") { enabled: Boolean, roomSize: Double, damping: Double, wetMix: Double, width: Double ->
            LokdinNativeBridge.nativeSetReverb(
                enabled,
                roomSize.toFloat(),
                damping.toFloat(),
                wetMix.toFloat(),
                width.toFloat()
            )
        }

        // --- Library Scanner, CUE, Lyrics, Artwork & Playlists ---
        AsyncFunction("getMusicFolders") {
            val ctx = appContext.reactContext
            if (ctx != null) LokdinLibraryScanner.getMusicFolders(ctx) else emptyList()
        }

        AsyncFunction("scanLibrary") { allowedFolders: List<String>, minDurationMs: Int ->
            val ctx = appContext.reactContext
            if (ctx != null) LokdinLibraryScanner.scanLibrary(ctx, allowedFolders, minDurationMs) else emptyList()
        }

        AsyncFunction("parseCueFile") { cuePath: String ->
            LokdinCueParser.parseCueFile(File(cuePath))
        }

        AsyncFunction("getSidecarLyrics") { trackPath: String ->
            LokdinLibraryScanner.getSidecarLyrics(trackPath)
        }

        AsyncFunction("getEmbeddedArtworkBase64") { uri: String ->
            val ctx = appContext.reactContext
            if (ctx != null) LokdinLibraryScanner.getEmbeddedArtworkBase64(ctx, uri) else null
        }

        AsyncFunction("parsePlaylistContent") { content: String ->
            LokdinLibraryScanner.parsePlaylistStreams(content)
        }

        AsyncFunction("readTextFile") { filePath: String ->
            val f = File(filePath)
            if (f.exists() && f.canRead()) runCatching { f.readText(Charsets.UTF_8) }.getOrNull() else null
        }

        AsyncFunction("writeTextFile") { filePath: String, content: String ->
            runCatching {
                val f = File(filePath)
                f.parentFile?.mkdirs()
                f.writeText(content, Charsets.UTF_8)
                true
            }.getOrDefault(false)
        }
    }
}