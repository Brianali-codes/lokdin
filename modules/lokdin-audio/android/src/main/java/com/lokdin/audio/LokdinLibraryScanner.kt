package com.lokdin.audio

import android.content.ContentUris
import android.content.Context
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.util.Base64
import java.io.File

object LokdinLibraryScanner {

    private val ALBUM_ART_URI: Uri = Uri.parse("content://media/external/audio/albumart")
    private val COVER_FILENAMES: List<String> = listOf(
        "cover.jpg", "cover.png", "folder.jpg", "folder.png", "front.jpg", "front.png"
    )

    fun getMusicFolders(context: Context): List<Map<String, Any?>> {
        val folderCounts = linkedMapOf<String, Int>()
        val projection = arrayOf(MediaStore.Audio.Media.DATA)
        val selection = "${MediaStore.Audio.Media.IS_MUSIC} != 0"

        context.contentResolver.query(
            MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
            projection,
            selection,
            null,
            null
        )?.use { cursor ->
            val dataCol = cursor.getColumnIndex(MediaStore.Audio.Media.DATA)
            while (cursor.moveToNext()) {
                val path = if (dataCol >= 0) cursor.getString(dataCol) else null
                if (!path.isNullOrBlank()) {
                    val parent = File(path).parent ?: continue
                    folderCounts[parent] = (folderCounts[parent] ?: 0) + 1
                }
            }
        }

        return folderCounts.entries
            .sortedBy { it.key.lowercase() }
            .map { (folderPath, count) ->
                mapOf(
                    "path" to folderPath,
                    "name" to File(folderPath).name.ifBlank { folderPath },
                    "trackCount" to count
                )
            }
    }

    fun scanLibrary(
        context: Context,
        allowedFolders: List<String>,
        minDurationMs: Int
    ): List<Map<String, Any?>> {
        val results = ArrayList<Map<String, Any?>>()
        val normalizedAllowed = allowedFolders
            .map { it.trimEnd('/', '\\') }
            .filter { it.isNotEmpty() }

        val projection = mutableListOf(
            MediaStore.Audio.Media._ID,
            MediaStore.Audio.Media.TITLE,
            MediaStore.Audio.Media.ARTIST,
            MediaStore.Audio.Media.ALBUM,
            MediaStore.Audio.Media.ALBUM_ID,
            MediaStore.Audio.Media.COMPOSER,
            MediaStore.Audio.Media.YEAR,
            MediaStore.Audio.Media.TRACK,
            MediaStore.Audio.Media.DURATION,
            MediaStore.Audio.Media.DATE_ADDED,
            MediaStore.Audio.Media.DATE_MODIFIED,
            MediaStore.Audio.Media.SIZE,
            MediaStore.Audio.Media.MIME_TYPE,
            MediaStore.Audio.Media.DATA
        )

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            projection.add(MediaStore.Audio.Media.ALBUM_ARTIST)
            projection.add(MediaStore.Audio.Media.GENRE)
            projection.add(MediaStore.Audio.Media.DISC_NUMBER)
            projection.add(MediaStore.Audio.Media.BITRATE)
        }

        val selection = "${MediaStore.Audio.Media.IS_MUSIC} != 0 AND ${MediaStore.Audio.Media.DURATION} >= ?"
        val selectionArgs = arrayOf(maxOf(0, minDurationMs).toString())

        val seenFolders = mutableSetOf<String>()
        val folderCoverCache = mutableMapOf<String, String?>()

        context.contentResolver.query(
            MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
            projection.toTypedArray(),
            selection,
            selectionArgs,
            "${MediaStore.Audio.Media.DATE_ADDED} DESC"
        )?.use { cursor ->
            val idCol = cursor.getColumnIndex(MediaStore.Audio.Media._ID)
            val titleCol = cursor.getColumnIndex(MediaStore.Audio.Media.TITLE)
            val artistCol = cursor.getColumnIndex(MediaStore.Audio.Media.ARTIST)
            val albumCol = cursor.getColumnIndex(MediaStore.Audio.Media.ALBUM)
            val albumIdCol = cursor.getColumnIndex(MediaStore.Audio.Media.ALBUM_ID)
            val composerCol = cursor.getColumnIndex(MediaStore.Audio.Media.COMPOSER)
            val yearCol = cursor.getColumnIndex(MediaStore.Audio.Media.YEAR)
            val trackCol = cursor.getColumnIndex(MediaStore.Audio.Media.TRACK)
            val durationCol = cursor.getColumnIndex(MediaStore.Audio.Media.DURATION)
            val dateAddedCol = cursor.getColumnIndex(MediaStore.Audio.Media.DATE_ADDED)
            val dateModCol = cursor.getColumnIndex(MediaStore.Audio.Media.DATE_MODIFIED)
            val sizeCol = cursor.getColumnIndex(MediaStore.Audio.Media.SIZE)
            val mimeCol = cursor.getColumnIndex(MediaStore.Audio.Media.MIME_TYPE)
            val dataCol = cursor.getColumnIndex(MediaStore.Audio.Media.DATA)

            val albumArtistCol = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                cursor.getColumnIndex(MediaStore.Audio.Media.ALBUM_ARTIST)
            } else -1
            val genreCol = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                cursor.getColumnIndex(MediaStore.Audio.Media.GENRE)
            } else -1
            val discCol = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                cursor.getColumnIndex(MediaStore.Audio.Media.DISC_NUMBER)
            } else -1
            val bitrateCol = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                cursor.getColumnIndex(MediaStore.Audio.Media.BITRATE)
            } else -1

            while (cursor.moveToNext()) {
                val id = if (idCol >= 0) cursor.getLong(idCol) else continue
                val path = if (dataCol >= 0) cursor.getString(dataCol).orEmpty() else ""
                val folderPath = if (path.isNotEmpty()) File(path).parent.orEmpty() else ""

                if (normalizedAllowed.isNotEmpty()) {
                    val allowed = normalizedAllowed.any { prefix ->
                        folderPath.equals(prefix, ignoreCase = true) ||
                            folderPath.startsWith("$prefix/", ignoreCase = true)
                    }
                    if (!allowed) continue
                }

                if (folderPath.isNotEmpty()) seenFolders.add(folderPath)

                val contentUri = ContentUris.withAppendedId(
                    MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
                    id
                ).toString()

                val albumId = if (albumIdCol >= 0) cursor.getLong(albumIdCol) else -1L
                val folderArt = folderCoverCache.getOrPut(folderPath) { findFolderCover(folderPath) }
                val artworkUri = folderArt ?: if (albumId > 0L) {
                    ContentUris.withAppendedId(ALBUM_ART_URI, albumId).toString()
                } else null

                val rawTrack = if (trackCol >= 0) cursor.getInt(trackCol) else 0
                val trackNum = if (rawTrack >= 1000) rawTrack % 1000 else rawTrack
                val discNum = if (discCol >= 0 && cursor.getInt(discCol) > 0) {
                    cursor.getInt(discCol)
                } else if (rawTrack >= 1000) {
                    rawTrack / 1000
                } else 1

                val fileName = if (path.isNotEmpty()) File(path).name else ""
                val artist = if (artistCol >= 0) cursor.getString(artistCol).orEmpty() else ""
                val albumArtist = if (albumArtistCol >= 0) cursor.getString(albumArtistCol).orEmpty() else ""

                results.add(
                    mapOf(
                        "id" to id.toString(),
                        "uri" to contentUri,
                        "path" to path,
                        "fileName" to fileName,
                        "folderPath" to folderPath,
                        "title" to (if (titleCol >= 0) cursor.getString(titleCol).orEmpty() else "").ifBlank { fileName },
                        "artist" to artist.ifBlank { "Unknown Artist" },
                        "album" to (if (albumCol >= 0) cursor.getString(albumCol).orEmpty() else "").ifBlank { "Unknown Album" },
                        "albumArtist" to albumArtist.ifBlank { artist.ifBlank { "Unknown Artist" } },
                        "composer" to (if (composerCol >= 0) cursor.getString(composerCol).orEmpty() else ""),
                        "genre" to (if (genreCol >= 0) cursor.getString(genreCol).orEmpty() else ""),
                        "year" to (if (yearCol >= 0) cursor.getInt(yearCol) else 0),
                        "trackNumber" to trackNum,
                        "discNumber" to discNum,
                        "durationMs" to (if (durationCol >= 0) cursor.getLong(durationCol).toDouble() else 0.0),
                        "dateAdded" to (if (dateAddedCol >= 0) cursor.getLong(dateAddedCol).toDouble() else 0.0),
                        "dateModified" to (if (dateModCol >= 0) cursor.getLong(dateModCol).toDouble() else 0.0),
                        "sizeBytes" to (if (sizeCol >= 0) cursor.getLong(sizeCol).toDouble() else 0.0),
                        "mimeType" to (if (mimeCol >= 0) cursor.getString(mimeCol).orEmpty() else ""),
                        "bitrate" to (if (bitrateCol >= 0) cursor.getInt(bitrateCol) else 0),
                        "artworkUri" to artworkUri,
                        "isCueTrack" to false
                    )
                )
            }
        }

        // Append any .cue sheet virtual tracks found in scanned folders
        for (folder in seenFolders) {
            val dir = File(folder)
            val cueFiles = dir.listFiles { f -> f.isFile && f.extension.equals("cue", ignoreCase = true) }
            cueFiles?.forEach { cue ->
                results.addAll(LokdinCueParser.parseCueFile(cue))
            }
        }

        return results
    }

    fun getSidecarLyrics(trackPath: String): String? {
        if (trackPath.isBlank()) return null
        val audioFile = File(trackPath)
        val parent = audioFile.parentFile ?: return null
        val base = audioFile.nameWithoutExtension
        val normalizedBase = base.lowercase()

        // 1. Direct match next to the audio file
        val directCandidates = listOf(
            File(parent, "$base.lrc"),
            File(parent, "$base.LRC"),
            File(parent, "$base.txt"),
            File(parent, "Lyrics/$base.lrc"),
            File(parent, "lyrics/$base.lrc")
        )
        directCandidates.firstOrNull { it.exists() && it.canRead() }?.let { f ->
            return runCatching { f.readText(Charsets.UTF_8) }.getOrNull()
        }

        // 2. Case-insensitive scan inside the track's folder
        val folderMatch = parent.listFiles { f ->
            f.isFile &&
                (f.extension.equals("lrc", ignoreCase = true) || f.extension.equals("txt", ignoreCase = true)) &&
                f.nameWithoutExtension.lowercase() == normalizedBase
        }?.firstOrNull { it.canRead() }
        if (folderMatch != null) {
            return runCatching { folderMatch.readText(Charsets.UTF_8) }.getOrNull()
        }

        // 3. Fallback global /Lyrics folder on shared storage
        val sharedLyrics = File(android.os.Environment.getExternalStorageDirectory(), "Lyrics/$base.lrc")
        if (sharedLyrics.exists() && sharedLyrics.canRead()) {
            return runCatching { sharedLyrics.readText(Charsets.UTF_8) }.getOrNull()
        }

        return null
    }

    fun getEmbeddedArtworkBase64(context: Context, uriString: String): String? {
        val retriever = MediaMetadataRetriever()
        return try {
            val uri = Uri.parse(uriString)
            if (uri.scheme == "content") {
                retriever.setDataSource(context, uri)
            } else {
                retriever.setDataSource(uri.path ?: uriString)
            }
            val art = retriever.embeddedPicture ?: return null
            "data:image/jpeg;base64," + Base64.encodeToString(art, Base64.NO_WRAP)
        } catch (_: Exception) {
            null
        } finally {
            try {
                retriever.release()
            } catch (_: Exception) {
            }
        }
    }

    fun parsePlaylistStreams(content: String): List<Map<String, Any?>> {
        val streams = ArrayList<Map<String, Any?>>()
        val lines = content.lines().map { it.trim() }.filter { it.isNotEmpty() }

        // .pls format
        if (lines.any { it.equals("[playlist]", ignoreCase = true) }) {
            val files = LinkedHashMap<String, String>()
            val titles = HashMap<String, String>()
            for (line in lines) {
                val eq = line.indexOf('=')
                if (eq <= 0) continue
                val key = line.substring(0, eq).trim()
                val value = line.substring(eq + 1).trim()
                if (key.startsWith("File", ignoreCase = true)) {
                    files[key.drop(4)] = value
                } else if (key.startsWith("Title", ignoreCase = true)) {
                    titles[key.drop(5)] = value
                }
            }
            for ((idx, url) in files) {
                streams.add(mapOf("title" to (titles[idx] ?: url), "uri" to url))
            }
            return streams
        }

        // .m3u / .m3u8 format
        var pendingTitle = ""
        for (line in lines) {
            if (line.startsWith("#EXTINF:", ignoreCase = true)) {
                pendingTitle = line.substringAfter(',', "").trim()
            } else if (!line.startsWith("#")) {
                streams.add(mapOf("title" to pendingTitle.ifBlank { line }, "uri" to line))
                pendingTitle = ""
            }
        }
        return streams
    }

    private fun findFolderCover(folderPath: String): String? {
        if (folderPath.isBlank()) return null
        val dir = File(folderPath)
        if (!dir.isDirectory) return null
        for (name in COVER_FILENAMES) {
            val f = File(dir, name)
            if (f.exists() && f.isFile) return "file://${f.absolutePath}"
        }
        return null
    }
}