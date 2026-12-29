package com.lokdin.audio

import android.content.ContentValues
import android.content.Context
import android.media.MediaMetadataRetriever
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import java.io.File

object LokdinTagEditor {

    fun getDetailedTrackInfo(context: Context, uriString: String, path: String): Map<String, Any?> {
        val retriever = MediaMetadataRetriever()
        return try {
            val uri = Uri.parse(uriString)
            if (uri.scheme == "content") {
                retriever.setDataSource(context, uri)
            } else {
                retriever.setDataSource(path.ifBlank { uri.path ?: uriString })
            }

            val sampleRate = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_SAMPLERATE)?.toIntOrNull() ?: 0
            } else 0

            val bitsPerSample = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_BITS_PER_SAMPLE)?.toIntOrNull() ?: 0
            } else 0

            val file = if (path.isNotBlank()) File(path) else null

            mapOf(
                "title" to retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE).orEmpty(),
                "artist" to retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST).orEmpty(),
                "album" to retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM).orEmpty(),
                "albumArtist" to retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUMARTIST).orEmpty(),
                "composer" to retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_COMPOSER).orEmpty(),
                "genre" to retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_GENRE).orEmpty(),
                "year" to (retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_YEAR)?.toIntOrNull() ?: 0),
                "trackNumber" to retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_CD_TRACK_NUMBER).orEmpty(),
                "discNumber" to retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DISC_NUMBER).orEmpty(),
                "bitrate" to (retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_BITRATE)?.toIntOrNull() ?: 0),
                "durationMs" to (retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull()?.toDouble() ?: 0.0),
                "mimeType" to retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_MIMETYPE).orEmpty(),
                "sampleRateHz" to sampleRate,
                "bitsPerSample" to bitsPerSample,
                "hasEmbeddedArt" to (retriever.embeddedPicture != null),
                "fileSizeBytes" to (file?.takeIf { it.exists() }?.length()?.toDouble() ?: 0.0),
                "path" to path
            )
        } catch (_: Exception) {
            mapOf("path" to path, "error" to true)
        } finally {
            runCatching { retriever.release() }
        }
    }

    fun saveSidecarLyrics(trackPath: String, lrcContent: String): Boolean {
        if (trackPath.isBlank() || lrcContent.isBlank()) return false
        return try {
            val audioFile = File(trackPath)
            val parent = audioFile.parentFile ?: return false
            val lrcFile = File(parent, "${audioFile.nameWithoutExtension}.lrc")
            lrcFile.writeText(lrcContent, Charsets.UTF_8)
            true
        } catch (_: Exception) {
            false
        }
    }

    fun updateMediaStoreMetadata(
        context: Context,
        uriString: String,
        path: String,
        title: String?,
        artist: String?,
        album: String?,
        genre: String?,
        year: Int?
    ): Boolean {
        return try {
            val uri = Uri.parse(uriString)
            val values = ContentValues()
            if (!title.isNullOrBlank()) values.put(MediaStore.Audio.Media.TITLE, title)
            if (!artist.isNullOrBlank()) values.put(MediaStore.Audio.Media.ARTIST, artist)
            if (!album.isNullOrBlank()) values.put(MediaStore.Audio.Media.ALBUM, album)
            if (year != null && year > 0) values.put(MediaStore.Audio.Media.YEAR, year)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && !genre.isNullOrBlank()) {
                values.put(MediaStore.Audio.Media.GENRE, genre)
            }

            if (values.size() == 0) return false
            val updated = context.contentResolver.update(uri, values, null, null)
            if (path.isNotBlank()) {
                MediaScannerConnection.scanFile(context, arrayOf(path), null, null)
            }
            updated > 0
        } catch (_: Exception) {
            false
        }
    }
}