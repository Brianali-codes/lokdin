package com.lokdin.audio

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.audio.DefaultAudioSink
import androidx.media3.session.LibraryResult
import androidx.media3.session.MediaLibraryService
import androidx.media3.session.MediaSession
import com.google.common.collect.ImmutableList
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture

@OptIn(UnstableApi::class)
class LokdinPlaybackService : MediaLibraryService() {

    private var mediaLibrarySession: MediaLibrarySession? = null

    private fun loadAutoTracks(): List<Map<String, Any?>> {
        return try {
            LokdinLibraryScanner.scanLibrary(applicationContext, emptyList(), 5000)
        } catch (e: Exception) {
            emptyList()
        }
    }

    private val libraryCallback = object : MediaLibrarySession.Callback {
        override fun onGetLibraryRoot(
            session: MediaLibrarySession,
            browser: MediaSession.ControllerInfo,
            params: LibraryParams?
        ): ListenableFuture<LibraryResult<MediaItem>> {
            val root = MediaItem.Builder()
                .setMediaId("lokdin_root")
                .setMediaMetadata(
                    MediaMetadata.Builder()
                        .setTitle("Lokdin")
                        .setIsBrowsable(true)
                        .setIsPlayable(false)
                        .build()
                )
                .build()
            return Futures.immediateFuture(LibraryResult.ofItem(root, params))
        }

        override fun onGetChildren(
            session: MediaLibrarySession,
            browser: MediaSession.ControllerInfo,
            parentId: String,
            page: Int,
            pageSize: Int,
            params: LibraryParams?
        ): ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> {
            if (parentId == "lokdin_root") {
                val allSongsNode = MediaItem.Builder()
                    .setMediaId("lokdin_all_songs")
                    .setMediaMetadata(
                        MediaMetadata.Builder()
                            .setTitle("All Songs")
                            .setIsBrowsable(true)
                            .setIsPlayable(false)
                            .build()
                    )
                    .build()
                return Futures.immediateFuture(
                    LibraryResult.ofItemList(ImmutableList.of(allSongsNode), params)
                )
            }

            if (parentId == "lokdin_all_songs") {
                val scanned = loadAutoTracks()
                val items = ArrayList<MediaItem>()

                for (t in scanned.take(200)) {
                    val uri = t["uri"] as? String ?: continue
                    val title = (t["title"] as? String).orEmpty().ifBlank { "Unknown Title" }
                    val artist = (t["artist"] as? String).orEmpty()
                    val album = (t["album"] as? String).orEmpty()
                    val art = t["artworkUri"] as? String

                    val meta = MediaMetadata.Builder()
                        .setTitle(title)
                        .setArtist(artist)
                        .setAlbumTitle(album)
                        .setIsBrowsable(false)
                        .setIsPlayable(true)
                    if (!art.isNullOrBlank()) {
                        meta.setArtworkUri(Uri.parse(art))
                    }

                    items.add(
                        MediaItem.Builder()
                            .setMediaId(uri)
                            .setUri(uri)
                            .setMediaMetadata(meta.build())
                            .build()
                    )
                }

                return Futures.immediateFuture(
                    LibraryResult.ofItemList(ImmutableList.copyOf(items), params)
                )
            }

            return Futures.immediateFuture(LibraryResult.ofItemList(ImmutableList.of(), params))
        }

        override fun onAddMediaItems(
            mediaSession: MediaSession,
            controller: MediaSession.ControllerInfo,
            mediaItems: MutableList<MediaItem>
        ): ListenableFuture<MutableList<MediaItem>> {
            val resolved = ArrayList<MediaItem>(mediaItems.size)
            for (item in mediaItems) {
                if (item.localConfiguration != null) {
                    resolved.add(item)
                } else {
                    resolved.add(item.buildUpon().setUri(item.mediaId).build())
                }
            }
            return Futures.immediateFuture(resolved)
        }
    }

    override fun onCreate() {
        super.onCreate()
        val player = getOrCreatePlayer(applicationContext)
        getOrCreateRouter(applicationContext).startListening()

        mediaLibrarySession = MediaLibrarySession.Builder(
            this,
            player,
            libraryCallback
        ).build()
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaLibrarySession? {
        return mediaLibrarySession
    }

    override fun onDestroy() {
        deviceRouter?.stopListening()
        mediaLibrarySession?.release()
        mediaLibrarySession = null
        super.onDestroy()
    }

    companion object {
        val oboeProcessor = LokdinOboeAudioProcessor()
        private var sharedPlayer: ExoPlayer? = null
        private var deviceRouter: LokdinDeviceRouter? = null
        private val mainHandler = Handler(Looper.getMainLooper())

        fun getOrCreateRouter(context: Context): LokdinDeviceRouter {
            deviceRouter?.let { return it }
            return LokdinDeviceRouter(context.applicationContext) {
                play(context.applicationContext)
            }.also { deviceRouter = it }
        }

        fun getOrCreatePlayer(context: Context): ExoPlayer {
            sharedPlayer?.let { return it }

            val renderersFactory = object : DefaultRenderersFactory(context) {
                override fun buildAudioSink(
                    context: Context,
                    enableFloatOutput: Boolean,
                    enableAudioTrackPlaybackParams: Boolean
                ): AudioSink {
                    return DefaultAudioSink.Builder(context)
                        .setAudioProcessors(arrayOf(oboeProcessor))
                        .build()
                }
            }

            val audioAttrs = AudioAttributes.Builder()
                .setUsage(C.USAGE_MEDIA)
                .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
                .build()

            return ExoPlayer.Builder(context, renderersFactory)
                .setAudioAttributes(audioAttrs, true)
                .setHandleAudioBecomingNoisy(true)
                .build()
                .also { sharedPlayer = it }
        }

        fun runOnMain(block: () -> Unit) {
            if (Looper.myLooper() == Looper.getMainLooper()) block()
            else mainHandler.post(block)
        }

        fun loadUri(context: Context, uri: String) = runOnMain {
            val player = getOrCreatePlayer(context)
            LokdinNativeBridge.nativeClearBuffer()
            player.setMediaItem(MediaItem.fromUri(uri))
            player.prepare()
        }

        fun setQueue(context: Context, uris: List<String>, startIndex: Int) = runOnMain {
            val player = getOrCreatePlayer(context)
            LokdinNativeBridge.nativeClearBuffer()
            val items = uris.map { MediaItem.fromUri(it) }
            val safeIndex = startIndex.coerceIn(0, maxOf(0, items.size - 1))
            player.setMediaItems(items, safeIndex, 0L)
            player.prepare()
        }

        fun play(context: Context) = runOnMain {
            LokdinNativeBridge.nativeSetMutedFade(false)
            getOrCreatePlayer(context).play()
        }

        fun pause(context: Context) = runOnMain {
            LokdinNativeBridge.nativeSetMutedFade(true)
            getOrCreatePlayer(context).pause()
        }

        fun togglePlayPause(context: Context) = runOnMain {
            val player = getOrCreatePlayer(context)
            if (player.isPlaying) pause(context) else play(context)
        }

        fun seekTo(context: Context, positionMs: Long) = runOnMain {
            LokdinNativeBridge.nativeSetMutedFade(true)
            LokdinNativeBridge.nativeClearBuffer()
            getOrCreatePlayer(context).seekTo(positionMs)
            LokdinNativeBridge.nativeSetMutedFade(false)
        }

        fun skipNext(context: Context) = runOnMain {
            val player = getOrCreatePlayer(context)
            if (player.hasNextMediaItem()) {
                LokdinNativeBridge.nativeClearBuffer()
                player.seekToNextMediaItem()
            }
        }

        fun skipPrevious(context: Context) = runOnMain {
            val player = getOrCreatePlayer(context)
            if (player.hasPreviousMediaItem()) {
                LokdinNativeBridge.nativeClearBuffer()
                player.seekToPreviousMediaItem()
            } else {
                seekTo(context, 0L)
            }
        }

        fun setPlaybackSpeed(context: Context, speed: Float, pitch: Float) = runOnMain {
            val safeSpeed = speed.coerceIn(0.25f, 4.0f)
            val safePitch = pitch.coerceIn(0.5f, 2.0f)
            getOrCreatePlayer(context).playbackParameters = PlaybackParameters(safeSpeed, safePitch)
        }

        fun setRepeatMode(context: Context, mode: Int) = runOnMain {
            val m = when (mode) {
                1 -> Player.REPEAT_MODE_ONE
                2 -> Player.REPEAT_MODE_ALL
                else -> Player.REPEAT_MODE_OFF
            }
            getOrCreatePlayer(context).repeatMode = m
        }

        fun setAudioFocusHandling(context: Context, handleFocus: Boolean) = runOnMain {
            val audioAttrs = AudioAttributes.Builder()
                .setUsage(C.USAGE_MEDIA)
                .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
                .build()
            getOrCreatePlayer(context).setAudioAttributes(audioAttrs, handleFocus)
        }
    }
}