package com.lokdin.audio

import java.io.File

object LokdinCueParser {

    fun parseCueFile(cueFile: File): List<Map<String, Any?>> {
        if (!cueFile.exists() || !cueFile.canRead()) return emptyList()

        val parentDir = cueFile.parentFile ?: return emptyList()
        var albumTitle = ""
        var albumArtist = ""
        var currentFile = ""

        data class RawTrack(
            val trackNumber: Int,
            var title: String = "",
            var performer: String = "",
            var startMs: Long = 0L,
            var audioFilePath: String = ""
        )

        val tracks = mutableListOf<RawTrack>()
        var currentTrack: RawTrack? = null

        val lines = runCatching { cueFile.readLines(Charsets.UTF_8) }.getOrDefault(emptyList())
        for (rawLine in lines) {
            val line = rawLine.trim()
            when {
                line.startsWith("FILE ", ignoreCase = true) -> {
                    val quoted = extractQuoted(line)
                    if (quoted.isNotEmpty()) {
                        currentFile = File(parentDir, quoted).absolutePath
                    }
                }
                line.startsWith("TRACK ", ignoreCase = true) -> {
                    val parts = line.split(Regex("\\s+"))
                    val num = parts.getOrNull(1)?.toIntOrNull() ?: (tracks.size + 1)
                    currentTrack = RawTrack(
                        trackNumber = num,
                        audioFilePath = currentFile
                    )
                    tracks.add(currentTrack)
                }
                line.startsWith("TITLE ", ignoreCase = true) -> {
                    val value = extractQuoted(line)
                    if (currentTrack == null) albumTitle = value else currentTrack.title = value
                }
                line.startsWith("PERFORMER ", ignoreCase = true) -> {
                    val value = extractQuoted(line)
                    if (currentTrack == null) albumArtist = value else currentTrack.performer = value
                }
                line.startsWith("INDEX 01 ", ignoreCase = true) -> {
                    val timeToken = line.substringAfter("INDEX 01 ", "").trim()
                    currentTrack?.startMs = cueTimeToMs(timeToken)
                }
            }
        }

        return tracks.mapIndexed { idx, t ->
            val nextTrack = tracks.getOrNull(idx + 1)
            val endMs = if (nextTrack != null && nextTrack.audioFilePath == t.audioFilePath) {
                nextTrack.startMs
            } else {
                -1L
            }
            val durationMs = if (endMs > t.startMs) endMs - t.startMs else 0L

            mapOf(
                "id" to "${cueFile.absolutePath}#${t.trackNumber}",
                "uri" to "file://${t.audioFilePath}",
                "path" to t.audioFilePath,
                "cuePath" to cueFile.absolutePath,
                "folderPath" to parentDir.absolutePath,
                "title" to t.title.ifBlank { "Track ${t.trackNumber}" },
                "artist" to t.performer.ifBlank { albumArtist.ifBlank { "Unknown Artist" } },
                "album" to albumTitle.ifBlank { cueFile.nameWithoutExtension },
                "albumArtist" to albumArtist.ifBlank { t.performer },
                "trackNumber" to t.trackNumber,
                "startMs" to t.startMs.toDouble(),
                "endMs" to endMs.toDouble(),
                "durationMs" to durationMs.toDouble(),
                "isCueTrack" to true
            )
        }
    }

    private fun extractQuoted(line: String): String {
        val first = line.indexOf('"')
        val last = line.lastIndexOf('"')
        if (first >= 0 && last > first) {
            return line.substring(first + 1, last)
        }
        return line.substringAfter(' ', "").trim()
    }

    // CUE format is MM:SS:FF where 75 frames = 1 second
    private fun cueTimeToMs(token: String): Long {
        val parts = token.split(":")
        if (parts.size != 3) return 0L
        val mins = parts[0].toLongOrNull() ?: 0L
        val secs = parts[1].toLongOrNull() ?: 0L
        val frames = parts[2].toLongOrNull() ?: 0L
        return (mins * 60_000L) + (secs * 1_000L) + ((frames * 1_000L) / 75L)
    }
}