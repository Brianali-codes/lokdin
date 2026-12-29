package com.lokdin.audio

import android.content.Intent
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.RandomAccessFile

class LokdinAudioModule : Module() {
    override fun definition() = ModuleDefinition {
        Name("LokdinAudio")

        // --- Transport & Gapless Queue (with Media3 Notification Metadata) ---
        AsyncFunction("loadTrack") { uri: String ->
            val ctx = appContext.reactContext
            if (ctx != null) {
                ctx.startService(Intent(ctx, LokdinPlaybackService::class.java))
                LokdinPlaybackService.loadUri(ctx, uri)
            }
        }

        AsyncFunction("loadTrackWithMetadata") {
            uri: String, title: String, artist: String, album: String, artworkUri: String? ->
            val ctx = appContext.reactContext
            if (ctx != null) {
                LokdinPlaybackService.loadUri(ctx, uri, title, artist, album, artworkUri)
            }
        }

        AsyncFunction("setQueue") { uris: List<String>, startIndex: Int ->
            val ctx = appContext.reactContext
            if (ctx != null) {
                ctx.startService(Intent(ctx, LokdinPlaybackService::class.java))
                LokdinPlaybackService.setQueue(ctx, uris, startIndex)
            }
        }

        AsyncFunction("setQueueWithMetadata") { tracks: List<Map<String, Any?>>, startIndex: Int ->
            val ctx = appContext.reactContext
            if (ctx != null) {
                LokdinPlaybackService.setQueueWithMetadata(ctx, tracks, startIndex)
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

        AsyncFunction("setFadeRamp") { targetGain: Double, durationMs: Double, curveType: Int ->
            LokdinNativeBridge.nativeSetFadeRamp(targetGain.toFloat(), durationMs.toFloat(), curveType)
        }

        // --- Hardware Output, Hi-Res Matching & Resume on Connect ---
        AsyncFunction("setOutputOptions") { audioApi: Int, exclusive: Boolean, bufferBurstMultiplier: Int ->
            LokdinPlaybackService.oboeProcessor.preferredAudioApi = audioApi
            LokdinPlaybackService.oboeProcessor.preferredExclusive = exclusive
            LokdinPlaybackService.oboeProcessor.bufferBurstMultiplier = bufferBurstMultiplier
            LokdinPlaybackService.oboeProcessor.restartOutputStream()
        }

        AsyncFunction("setHiResRateMatch") { enabled: Boolean ->
            LokdinPlaybackService.oboeProcessor.hiResRateMatch = enabled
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

        // --- Snapshots, Bluetooth Codec & Honest Audio Info Telemetry ---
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
                ActiveAudioRoute("speaker", "Phone Speaker", "speaker:default", listOf(48000))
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
                "deviceId" to route.deviceId,
                "supportedSampleRates" to route.supportedSampleRates,
                "audioApi" to apiName,
                "isResampled" to (srcRate != outRate)
            )
        }

        AsyncFunction("getBluetoothCodecInfo") {
            val ctx = appContext.reactContext
                ?: return@AsyncFunction mapOf("connected" to false, "codecName" to "Not Connected")
            LokdinBluetoothInspector.getCodecSnapshot(ctx)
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

        // --- Core 64-Bit C++ DSP Controls ---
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

        AsyncFunction("setSoftwareVolume") { linearGain: Double ->
            LokdinNativeBridge.nativeSetSoftwareVolume(linearGain.toFloat())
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

        // --- Block 1 Advanced 64-Bit DSP Controls ---
        AsyncFunction("setSubBassSynth") { drive: Double, subMix: Double, cutoffHz: Double ->
            LokdinNativeBridge.nativeSetSubBassSynth(drive.toFloat(), subMix.toFloat(), cutoffHz.toFloat())
        }

        AsyncFunction("setAnalogColor") { tubeDrive: Double, tapeDrive: Double, exciterMix: Double ->
            LokdinNativeBridge.nativeSetAnalogColor(tubeDrive.toFloat(), tapeDrive.toFloat(), exciterMix.toFloat())
        }

        AsyncFunction("setMultibandComp") {
            lowThreshDb: Double, midThreshDb: Double, highThreshDb: Double,
            ratio: Double, makeupDb: Double, mix: Double ->
            LokdinNativeBridge.nativeSetMultibandComp(
                lowThreshDb.toFloat(),
                midThreshDb.toFloat(),
                highThreshDb.toFloat(),
                ratio.toFloat(),
                makeupDb.toFloat(),
                mix.toFloat()
            )
        }

        AsyncFunction("setSpatialFx") { crossfeedAmount: Double, haasMs: Double, invertL: Boolean, invertR: Boolean ->
            LokdinNativeBridge.nativeSetSpatialFx(crossfeedAmount.toFloat(), haasMs.toFloat(), invertL, invertR)
        }

        AsyncFunction("setLoudness") { amount: Double ->
            LokdinNativeBridge.nativeSetLoudness(amount.toFloat())
        }

        AsyncFunction("setOutputHygiene") { dcBlocker: Boolean, dither: Boolean ->
            LokdinNativeBridge.nativeSetOutputHygiene(dcBlocker, dither)
        }

        AsyncFunction("setDspBypass") { bypass: Boolean, loudnessMatched: Boolean ->
            LokdinNativeBridge.nativeSetDspBypass(bypass, loudnessMatched)
        }

        // --- Library Scanner, Tag Editor, Lyrics, Artwork, ReplayGain & Persistent Files ---
        AsyncFunction("getMusicFolders") {
            val ctx = appContext.reactContext ?: return@AsyncFunction emptyList<Map<String, Any?>>()
            LokdinLibraryScanner.getMusicFolders(ctx)
        }

        AsyncFunction("scanLibrary") { allowedFolders: List<String>, minDurationMs: Int ->
            val ctx = appContext.reactContext ?: return@AsyncFunction emptyList<Map<String, Any?>>()
            LokdinLibraryScanner.scanLibrary(ctx, allowedFolders, minDurationMs)
        }

        AsyncFunction("getSidecarLyrics") { trackPath: String ->
            LokdinLibraryScanner.getSidecarLyrics(trackPath)
        }

        AsyncFunction("saveSidecarLyrics") { trackPath: String, lrcContent: String ->
            LokdinTagEditor.saveSidecarLyrics(trackPath, lrcContent)
        }

        AsyncFunction("getDetailedTrackInfo") { uriString: String, path: String ->
            val ctx = appContext.reactContext ?: return@AsyncFunction emptyMap<String, Any?>()
            LokdinTagEditor.getDetailedTrackInfo(ctx, uriString, path)
        }

        AsyncFunction("updateTrackMetadata") {
            uriString: String, path: String, title: String?, artist: String?, album: String?, genre: String?, year: Int? ->
            val ctx = appContext.reactContext ?: return@AsyncFunction false
            LokdinTagEditor.updateMediaStoreMetadata(ctx, uriString, path, title, artist, album, genre, year)
        }

        AsyncFunction("getEmbeddedArtworkBase64") { uriString: String ->
            val ctx = appContext.reactContext ?: return@AsyncFunction null
            LokdinLibraryScanner.getEmbeddedArtworkBase64(ctx, uriString)
        }

        AsyncFunction("readReplayGainDb") { trackPath: String, preferAlbum: Boolean ->
            readReplayGainFromFile(trackPath, preferAlbum)
        }

        AsyncFunction("parsePlaylistStreams") { content: String ->
            LokdinLibraryScanner.parsePlaylistStreams(content)
        }

        AsyncFunction("writeAppFile") { fileName: String, content: String ->
            val ctx = appContext.reactContext ?: return@AsyncFunction false
            val safeName = fileName.replace(Regex("[^a-zA-Z0-9._-]"), "_")
            val target = File(ctx.filesDir, safeName)
            target.writeText(content, Charsets.UTF_8)
            true
        }

        AsyncFunction("readAppFile") { fileName: String ->
            val ctx = appContext.reactContext ?: return@AsyncFunction null
            val safeName = fileName.replace(Regex("[^a-zA-Z0-9._-]"), "_")
            val target = File(ctx.filesDir, safeName)
            if (target.exists() && target.canRead()) target.readText(Charsets.UTF_8) else null
        }
    }

    private fun readReplayGainFromFile(path: String, preferAlbum: Boolean): Double? {
        if (path.isBlank()) return null
        val file = File(path)
        if (!file.exists() || !file.canRead()) return null
        return try {
            val readLen = minOf(file.length(), 65536L).toInt()
            val bytes = ByteArray(readLen)
            RandomAccessFile(file, "r").use { raf ->
                raf.readFully(bytes)
            }
            val text = String(bytes, Charsets.ISO_8859_1)
            val keys = if (preferAlbum) {
                listOf("REPLAYGAIN_ALBUM_GAIN", "REPLAYGAIN_TRACK_GAIN")
            } else {
                listOf("REPLAYGAIN_TRACK_GAIN", "REPLAYGAIN_ALBUM_GAIN")
            }
            for (key in keys) {
                val regex = Regex("$key[=\\x00\\s:]+([+-]?\\d+(?:\\.\\d+)?)\\s*dB?", RegexOption.IGNORE_CASE)
                val match = regex.find(text)
                val db = match?.groupValues?.getOrNull(1)?.toDoubleOrNull()
                if (db != null) return db
            }
            null
        } catch (_: Exception) {
            null
        }
    }
}