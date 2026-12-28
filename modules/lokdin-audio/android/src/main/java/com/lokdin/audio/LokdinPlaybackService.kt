package com.lokdin.audio

import android.content.Context
import android.os.Handler
import android.os.Looper
import androidx.annotation.OptIn
import androidx.media3.common.MediaItem
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.audio.DefaultAudioSink
import androidx.media3.session.MediaLibraryService
import androidx.media3.session.MediaSession

@OptIn(UnstableApi::class)
class LokdinPlaybackService : MediaLibraryService() {

    private var mediaLibrarySession: MediaLibrarySession? = null

    override fun onCreate() {
        super.onCreate()
        val player = getOrCreatePlayer(applicationContext)
        mediaLibrarySession = MediaLibrarySession.Builder(
            this,
            player,
            object : MediaLibrarySession.Callback {}
        ).build()
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaLibrarySession? {
        return mediaLibrarySession
    }

    override fun onDestroy() {
        mediaLibrarySession?.release()
        mediaLibrarySession = null
        super.onDestroy()
    }

    companion object {
        val oboeProcessor = LokdinOboeAudioProcessor()
        private var sharedPlayer: ExoPlayer? = null
        private val mainHandler = Handler(Looper.getMainLooper())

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

            return ExoPlayer.Builder(context, renderersFactory)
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

        fun play(context: Context) = runOnMain {
            getOrCreatePlayer(context).play()
        }

        fun pause(context: Context) = runOnMain {
            getOrCreatePlayer(context).pause()
        }

        fun seekTo(context: Context, positionMs: Long) = runOnMain {
            LokdinNativeBridge.nativeClearBuffer()
            getOrCreatePlayer(context).seekTo(positionMs)
        }
    }
}