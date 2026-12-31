package com.lokdin.audio

import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.RandomAccessFile

class LokdinAudioModule : Module() {

    private fun readReplayGainFromFile(trackPath: String, preferAlbum: Boolean): Double? {
        if (trackPath.isBlank()) return null
        return runCatching {
            val file = File(trackPath)
            if (!file.exists() || !file.canRead()) return@runCatching null
            val maxBytes = minOf(file.length(), 65536L).toInt()
            if (maxBytes <= 0) return@runCatching null
            val buf = ByteArray(maxBytes)
            RandomAccessFile(file, "r").use { raf -> raf.readFully(buf) }
            val text = String(buf, Charsets.ISO_8859_1)

            val trackRegex = Regex("REPLAYGAIN_TRACK_GAIN[=:\\u0000\\s]+([+-]?\\d+(?:\\.\\d+)?)\\s*dB", RegexOption.IGNORE_CASE)
            val albumRegex = Regex("REPLAYGAIN_ALBUM_GAIN[=:\\u0000\\s]+([+-]?\\d+(?:\\.\\d+)?)\\s*dB", RegexOption.IGNORE_CASE)

            val first = if (preferAlbum) albumRegex.find(text) else trackRegex.find(text)
            val fallback = if (preferAlbum) trackRegex.find(text) else albumRegex.find(text)
            (first ?: fallback)?.groupValues?.getOrNull(1)?.toDoubleOrNull()
        }.getOrNull()
    }

    override fun definition() = ModuleDefinition {
        Name("LokdinAudio")

        // --- Transport & Gapless Queue ---
        AsyncFunction("loadTrack") { uri: String ->
            val ctx = appContext.reactContext
            if (ctx != null) {
                LokdinPlaybackService.loadUri(ctx, uri)
            }
        }

        AsyncFunction("loadTrackWithMetadata") { meta: Map<String, Any?> ->
            val ctx = appContext.reactContext
            val uri = meta["uri"] as? String
            if (ctx != null && uri != null) {
                LokdinPlaybackService.loadUri(
                    ctx,
                    uri = uri,
                    title = (meta["title"] as? String).orEmpty(),
                    artist = (meta["artist"] as? String).orEmpty(),
                    album = (meta["album"] as? String).orEmpty(),
                    artworkUri = meta["artworkUri"] as? String
                )
            }
        }

        AsyncFunction("setQueue") { uris: List<String>, startIndex: Int ->
            val ctx = appContext.reactContext
            if (ctx != null) {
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


        AsyncFunction("setShuffleEnabled") { enabled: Boolean ->
            val ctx = appContext.reactContext
            if (ctx != null) LokdinPlaybackService.setShuffleEnabled(ctx, enabled)
        }

        AsyncFunction("setFavoriteState") { isFavorite: Boolean ->
            LokdinPlaybackService.setFavoriteState(isFavorite)
        }

        AsyncFunction("consumeFavoriteToggle") {
            LokdinPlaybackService.consumePendingFavoriteToggle()
        }

        AsyncFunction("hasAllFilesAccess") {
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.R) {
                android.os.Environment.isExternalStorageManager()
            } else {
                true
            }
        }

        AsyncFunction("requestAllFilesAccess") {
            val ctx = appContext.reactContext ?: return@AsyncFunction false
            if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.R) {
                return@AsyncFunction true
            }
            if (android.os.Environment.isExternalStorageManager()) {
                return@AsyncFunction true
            }
            runCatching {
                val intent = android.content.Intent(
                    android.provider.Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION,
                    android.net.Uri.parse("package:${ctx.packageName}")
                ).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
                ctx.startActivity(intent)
                true
            }.getOrElse {
                runCatching {
                    val fallback = android.content.Intent(
                        android.provider.Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION
                    ).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
                    ctx.startActivity(fallback)
                    true
                }.getOrDefault(false)
            }
        }

        // --- Hardware Output, Crossfade, Audio Focus & Resume on Connect ---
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

        AsyncFunction("setFadeRamp") { targetGain: Double, durationMs: Double, curveType: Int ->
            LokdinNativeBridge.nativeSetFadeRamp(targetGain.toFloat(), durationMs.toFloat(), curveType)
        }

        AsyncFunction("setCrossfade") { durationMs: Int, curveType: Int ->
            LokdinPlaybackService.setCrossfade(durationMs, curveType)
        }

        AsyncFunction("setSoftwareVolume") { linearGain: Double ->
            LokdinNativeBridge.nativeSetSoftwareVolume(linearGain.toFloat())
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
            if (ctx != null) LokdinBluetoothInspector.getCodecSnapshot(ctx)
            else mapOf(
                "connected" to false,
                "deviceName" to "None",
                "codecName" to "Not Connected",
                "sampleRateHz" to 48000,
                "bitsPerSample" to 16,
                "channelMode" to "Stereo",
                "supportedEncodings" to emptyList<String>(),
                "supportedSampleRates" to emptyList<Int>()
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

        AsyncFunction("setSubBassSynth") { drive: Double, subMix: Double, cutoffHz: Double ->
            LokdinNativeBridge.nativeSetSubBassSynth(drive.toFloat(), subMix.toFloat(), cutoffHz.toFloat())
        }

        AsyncFunction("setAnalogColor") { tubeDrive: Double, tapeDrive: Double, exciterMix: Double ->
            LokdinNativeBridge.nativeSetAnalogColor(tubeDrive.toFloat(), tapeDrive.toFloat(), exciterMix.toFloat())
        }

        AsyncFunction("setMultibandComp") { lowThreshDb: Double, midThreshDb: Double, highThreshDb: Double, ratio: Double, makeupDb: Double, mix: Double ->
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

        // --- Library Scanner, CUE, Lyrics, Tags, ReplayGain & App Files ---
        AsyncFunction("getMusicFolders") {
            val ctx = appContext.reactContext
            if (ctx != null) LokdinLibraryScanner.getMusicFolders(ctx) else emptyList<Map<String, Any?>>()
        }

        AsyncFunction("scanLibrary") { allowedFolders: List<String>, minDurationMs: Int ->
            val ctx = appContext.reactContext
            if (ctx != null) LokdinLibraryScanner.scanLibrary(ctx, allowedFolders, minDurationMs) else emptyList<Map<String, Any?>>()
        }

        AsyncFunction("parseCueFile") { cuePath: String ->
            LokdinCueParser.parseCueFile(File(cuePath))
        }

        AsyncFunction("getSidecarLyrics") { trackPath: String ->
            LokdinLibraryScanner.getSidecarLyrics(trackPath)
        }

        AsyncFunction("saveSidecarLyrics") { trackPath: String, content: String ->
            LokdinTagEditor.saveSidecarLyrics(trackPath, content)
        }

        AsyncFunction("readReplayGainDb") { trackPath: String, preferAlbum: Boolean ->
            readReplayGainFromFile(trackPath, preferAlbum)
        }

        AsyncFunction("getDetailedTrackInfo") { uri: String, path: String? ->
            val ctx = appContext.reactContext
            if (ctx != null) LokdinTagEditor.getDetailedTrackInfo(ctx, uri, path.orEmpty()) else emptyMap<String, Any?>()
        }

        AsyncFunction("updateTrackMetadata") { uri: String, path: String?, tags: Map<String, Any?> ->
            val ctx = appContext.reactContext
            if (ctx != null) {
                LokdinTagEditor.updateMediaStoreMetadata(
                    ctx,
                    uri,
                    path.orEmpty(),
                    tags["title"] as? String,
                    tags["artist"] as? String,
                    tags["album"] as? String,
                    tags["genre"] as? String,
                    (tags["year"] as? Number)?.toInt()
                )
            } else {
                false
            }
        }

        AsyncFunction("getEmbeddedArtworkBase64") { uri: String ->
            val ctx = appContext.reactContext
            if (ctx != null) LokdinLibraryScanner.getEmbeddedArtworkBase64(ctx, uri) else null
        }

        AsyncFunction("parsePlaylistContent") { content: String ->
            LokdinLibraryScanner.parsePlaylistStreams(content)
        }

        AsyncFunction("readAppFile") { fileName: String ->
            val ctx = appContext.reactContext ?: return@AsyncFunction null
            val f = File(ctx.filesDir, fileName)
            if (f.exists() && f.canRead()) runCatching { f.readText(Charsets.UTF_8) }.getOrNull() else null
        }

        AsyncFunction("writeAppFile") { fileName: String, content: String ->
            val ctx = appContext.reactContext ?: return@AsyncFunction false
            runCatching {
                val f = File(ctx.filesDir, fileName)
                f.parentFile?.mkdirs()
                f.writeText(content, Charsets.UTF_8)
                true
            }.getOrDefault(false)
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