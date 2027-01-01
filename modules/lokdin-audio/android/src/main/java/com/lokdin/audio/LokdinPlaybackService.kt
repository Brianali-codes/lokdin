package com.lokdin.audio

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import androidx.annotation.OptIn
import androidx.core.content.ContextCompat
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.SonicAudioProcessor
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.audio.DefaultAudioSink.AudioProcessorChain
import androidx.media3.exoplayer.audio.DefaultAudioSink
import androidx.media3.session.CommandButton
import androidx.media3.session.DefaultMediaNotificationProvider
import androidx.media3.session.LibraryResult
import androidx.media3.session.MediaLibraryService
import androidx.media3.session.MediaSession
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionResult
import com.google.common.collect.ImmutableList
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture

@OptIn(UnstableApi::class)
class LokdinPlaybackService : MediaLibraryService() {

    private var mediaLibrarySession: MediaLibrarySession? = null
    private var notificationPlayerListener: Player.Listener? = null

    private fun buildShuffleButton(enabled: Boolean): CommandButton {
        return CommandButton.Builder()
            .setDisplayName(if (enabled) "Shuffle On" else "Shuffle Off")
            .setIconResId(if (enabled) R.drawable.ic_lokdin_shuffle_on else R.drawable.ic_lokdin_shuffle_off)
            .setSessionCommand(SessionCommand(CMD_TOGGLE_SHUFFLE, Bundle.EMPTY))
            .build()
    }

    private fun buildFavoriteButton(isFav: Boolean): CommandButton {
        return CommandButton.Builder()
            .setDisplayName(if (isFav) "Remove Favorite" else "Favorite")
            .setIconResId(if (isFav) R.drawable.ic_lokdin_fav_on else R.drawable.ic_lokdin_fav_off)
            .setSessionCommand(SessionCommand(CMD_TOGGLE_FAVORITE, Bundle.EMPTY))
            .build()
    }

    private fun buildCustomButtons(player: Player): ImmutableList<CommandButton> {
        return ImmutableList.of(
            buildShuffleButton(player.shuffleModeEnabled),
            buildFavoriteButton(currentTrackFavorite)
        )
    }

    private fun loadAutoTracks(): List<Map<String, Any?>> {
        return try {
            LokdinLibraryScanner.scanLibrary(applicationContext, emptyList(), 5000)
        } catch (_: Exception) {
            emptyList()
        }
    }

    private val libraryCallback = object : MediaLibrarySession.Callback {
        override fun onConnect(
            session: MediaSession,
            controller: MediaSession.ControllerInfo
        ): MediaSession.ConnectionResult {
            val sessionCommands = MediaSession.ConnectionResult.DEFAULT_SESSION_AND_LIBRARY_COMMANDS
                .buildUpon()
                .add(SessionCommand(CMD_TOGGLE_SHUFFLE, Bundle.EMPTY))
                .add(SessionCommand(CMD_TOGGLE_FAVORITE, Bundle.EMPTY))
                .build()
            return MediaSession.ConnectionResult.AcceptedResultBuilder(session)
                .setAvailableSessionCommands(sessionCommands)
                .build()
        }

        override fun onCustomCommand(
            session: MediaSession,
            controller: MediaSession.ControllerInfo,
            customCommand: SessionCommand,
            args: Bundle
        ): ListenableFuture<SessionResult> {
            when (customCommand.customAction) {
                CMD_TOGGLE_SHUFFLE -> {
                    val player = session.player
                    player.shuffleModeEnabled = !player.shuffleModeEnabled
                    refreshNotificationButtons()
                    return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
                }
                CMD_TOGGLE_FAVORITE -> {
                    currentTrackFavorite = !currentTrackFavorite
                    pendingFavoriteToggleUri = session.player.currentMediaItem?.mediaId ?: ""
                    refreshNotificationButtons()
                    return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
                }
            }
            return super.onCustomCommand(session, controller, customCommand, args)
        }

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
                    items.add(buildMediaItem(uri, title, artist, album, art))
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
                if (item.localConfiguration != null) resolved.add(item)
                else resolved.add(item.buildUpon().setUri(item.mediaId).build())
            }
            return Futures.immediateFuture(resolved)
        }
    }

    override fun onCreate() {
        super.onCreate()

        // Custom layout order: [Shuffle (Leftmost), Prev, Play/Pause, Next, Favorite (Rightmost)]
        val notificationProvider = object : DefaultMediaNotificationProvider(this) {
            override fun getMediaButtons(
                session: MediaSession,
                playerCommands: Player.Commands,
                customLayout: ImmutableList<CommandButton>,
                showPauseButton: Boolean
            ): ImmutableList<CommandButton> {
                val standard = super.getMediaButtons(
                    session,
                    playerCommands,
                    ImmutableList.of(),
                    showPauseButton
                )
                val ordered = ImmutableList.builder<CommandButton>()
                ordered.add(buildShuffleButton(session.player.shuffleModeEnabled))
                ordered.addAll(standard)
                ordered.add(buildFavoriteButton(currentTrackFavorite))
                return ordered.build()
            }
        }
        setMediaNotificationProvider(notificationProvider)

        val player = getOrCreatePlayer(applicationContext)
        getOrCreateRouter(applicationContext).startListening()

        val launchIntent = packageManager.getLaunchIntentForPackage(packageName)
        val sessionActivity = launchIntent?.let {
            PendingIntent.getActivity(
                this,
                0,
                it,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        }

        val builder = MediaLibrarySession.Builder(this, player, libraryCallback)
        if (sessionActivity != null) {
            builder.setSessionActivity(sessionActivity)
        }

        val session = builder.build()
        mediaLibrarySession = session
        addSession(session) // CRITICAL: attaches Media3's MediaNotificationManager
        session.setCustomLayout(buildCustomButtons(player))
        activeService = this

        val listener = object : Player.Listener {
            override fun onIsPlayingChanged(isPlaying: Boolean) {
                refreshNotificationButtons()
            }

            override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
                refreshNotificationButtons()
            }

            override fun onPlaybackStateChanged(playbackState: Int) {
                if (playbackState == Player.STATE_READY) {
                    refreshNotificationButtons()
                }
            }
        }
        notificationPlayerListener = listener
        player.addListener(listener)

        if (player.playWhenReady || player.isPlaying) {
            onUpdateNotification(session, true)
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val result = super.onStartCommand(intent, flags, startId)
        mediaLibrarySession?.let { session ->
            if (session.player.playWhenReady || session.player.isPlaying) {
                onUpdateNotification(session, true)
            }
        }
        return result
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        val player = mediaLibrarySession?.player
        if (player == null || !player.playWhenReady || player.mediaItemCount == 0) {
            stopSelf()
        }
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaLibrarySession? {
        return mediaLibrarySession
    }

    override fun onDestroy() {
        activeService = null
        notificationPlayerListener?.let { sharedPlayer?.removeListener(it) }
        notificationPlayerListener = null
        deviceRouter?.stopListening()
        mediaLibrarySession?.let {
            removeSession(it)
            it.release()
        }
        mediaLibrarySession = null
        super.onDestroy()
    }

    fun refreshNotificationButtons() {
        mediaLibrarySession?.let { session ->
            session.setCustomLayout(buildCustomButtons(session.player))
            onUpdateNotification(session, session.player.playWhenReady || session.player.isPlaying)
        }
    }

    fun triggerNotificationUpdate() {
        refreshNotificationButtons()
    }

    companion object {
        const val CMD_TOGGLE_SHUFFLE = "com.lokdin.audio.TOGGLE_SHUFFLE"
        const val CMD_TOGGLE_FAVORITE = "com.lokdin.audio.TOGGLE_FAVORITE"

        val oboeProcessor = LokdinOboeAudioProcessor()
        val crossfadeProcessor = LokdinOboeAudioProcessor(isCrossfadeDeck = true)
        private var sharedPlayer: ExoPlayer? = null
        private var crossfadeOutPlayer: ExoPlayer? = null
        private var deviceRouter: LokdinDeviceRouter? = null
        @Volatile private var activeService: LokdinPlaybackService? = null
        @Volatile var crossfadeDurationMs: Int = 0
        @Volatile var crossfadeCurveType: Int = 1
        @Volatile var currentTrackFavorite: Boolean = false
        @Volatile var pendingFavoriteToggleUri: String? = null
        private var stopCrossfadeRunnable: Runnable? = null
        private val mainHandler = Handler(Looper.getMainLooper())

        fun setCrossfade(durationMs: Int, curveType: Int) {
            crossfadeDurationMs = durationMs.coerceIn(0, 12000)
            crossfadeCurveType = curveType.coerceIn(0, 2)
        }

        fun setShuffleEnabled(context: Context, enabled: Boolean) = runOnMain {
            getOrCreatePlayer(context).shuffleModeEnabled = enabled
            activeService?.refreshNotificationButtons()
        }

        fun setFavoriteState(isFavorite: Boolean) = runOnMain {
            if (currentTrackFavorite != isFavorite) {
                currentTrackFavorite = isFavorite
                activeService?.refreshNotificationButtons()
            }
        }

        fun consumePendingFavoriteToggle(): String? {
            val uri = pendingFavoriteToggleUri
            pendingFavoriteToggleUri = null
            return uri
        }

        private class LokdinAudioProcessorChain(
            private val sinkProcessor: LokdinOboeAudioProcessor
        ) : AudioProcessorChain {
            private val sonic = SonicAudioProcessor()
            private val chain: Array<AudioProcessor> = arrayOf(sonic, sinkProcessor)
            override fun getAudioProcessors(): Array<AudioProcessor> = chain
            override fun applyPlaybackParameters(playbackParameters: PlaybackParameters): PlaybackParameters {
                sonic.setSpeed(playbackParameters.speed)
                sonic.setPitch(playbackParameters.pitch)
                return playbackParameters
            }
            override fun applySkipSilenceEnabled(skipSilenceEnabled: Boolean): Boolean = false
            override fun getMediaDuration(playoutDuration: Long): Long = sonic.getMediaDuration(playoutDuration)
            override fun getSkippedOutputFrameCount(): Long = 0L
        }

        private fun getOrCreateCrossfadePlayer(context: Context): ExoPlayer {
            crossfadeOutPlayer?.let { return it }
            val rf = object : DefaultRenderersFactory(context) {
                override fun buildAudioSink(
                    context: Context,
                    enableFloatOutput: Boolean,
                    enableAudioTrackPlaybackParams: Boolean
                ): AudioSink {
                    return DefaultAudioSink.Builder(context)
                        .setAudioProcessorChain(LokdinAudioProcessorChain(crossfadeProcessor))
                        .build()
                }
            }
            return ExoPlayer.Builder(context, rf).build().also { crossfadeOutPlayer = it }
        }

        fun buildMediaItem(
            uri: String,
            title: String = "",
            artist: String = "",
            album: String = "",
            artworkUri: String? = null
        ): MediaItem {
            val meta = MediaMetadata.Builder()
                .setIsBrowsable(false)
                .setIsPlayable(true)
            if (title.isNotBlank()) meta.setTitle(title)
            if (artist.isNotBlank()) meta.setArtist(artist)
            if (album.isNotBlank()) meta.setAlbumTitle(album)
            if (!artworkUri.isNullOrBlank()) {
                runCatching { meta.setArtworkUri(Uri.parse(artworkUri)) }
            }
            return MediaItem.Builder()
                .setMediaId(uri)
                .setUri(uri)
                .setMediaMetadata(meta.build())
                .build()
        }

        private fun ensureServiceStarted(context: Context, promoteForeground: Boolean = false) {
            runCatching {
                val intent = Intent(context, LokdinPlaybackService::class.java)
                if (promoteForeground) {
                    ContextCompat.startForegroundService(context, intent)
                } else {
                    context.startService(intent)
                }
            }
        }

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
                        .setAudioProcessorChain(LokdinAudioProcessorChain(oboeProcessor))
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

        fun loadUri(
            context: Context,
            uri: String,
            title: String = "",
            artist: String = "",
            album: String = "",
            artworkUri: String? = null
        ) = runOnMain {
            ensureServiceStarted(context, promoteForeground = false)
            val player = getOrCreatePlayer(context)
            LokdinNativeBridge.nativeClearBuffer()
            player.setMediaItem(buildMediaItem(uri, title, artist, album, artworkUri))
            player.prepare()
            activeService?.triggerNotificationUpdate()
        }

        fun setQueue(context: Context, uris: List<String>, startIndex: Int) = runOnMain {
            ensureServiceStarted(context, promoteForeground = false)
            val player = getOrCreatePlayer(context)
            LokdinNativeBridge.nativeClearBuffer()
            val items = uris.map { buildMediaItem(it) }
            val safeIndex = startIndex.coerceIn(0, maxOf(0, items.size - 1))
            player.setMediaItems(items, safeIndex, 0L)
            player.prepare()
            activeService?.triggerNotificationUpdate()
        }

        fun setQueueWithMetadata(
            context: Context,
            tracks: List<Map<String, Any?>>,
            startIndex: Int
        ) = runOnMain {
            ensureServiceStarted(context, promoteForeground = false)
            val player = getOrCreatePlayer(context)
            LokdinNativeBridge.nativeClearBuffer()
            val items = tracks.mapNotNull { t ->
                val uri = t["uri"] as? String ?: return@mapNotNull null
                buildMediaItem(
                    uri = uri,
                    title = (t["title"] as? String).orEmpty(),
                    artist = (t["artist"] as? String).orEmpty(),
                    album = (t["album"] as? String).orEmpty(),
                    artworkUri = t["artworkUri"] as? String
                )
            }
            if (items.isEmpty()) return@runOnMain
            val safeIndex = startIndex.coerceIn(0, maxOf(0, items.size - 1))
            player.setMediaItems(items, safeIndex, 0L)
            player.prepare()
            activeService?.triggerNotificationUpdate()
        }

        fun play(context: Context) = runOnMain {
            ensureServiceStarted(context, promoteForeground = true)
            LokdinNativeBridge.nativeSetMutedFade(false)
            getOrCreatePlayer(context).play()
            activeService?.triggerNotificationUpdate()
        }

        fun pause(context: Context) = runOnMain {
            LokdinNativeBridge.nativeSetMutedFade(true)
            getOrCreatePlayer(context).pause()
            activeService?.triggerNotificationUpdate()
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
            if (!player.hasNextMediaItem()) return@runOnMain

            val xfMs = crossfadeDurationMs
            val outgoingItem = player.currentMediaItem
            val outgoingPos = player.currentPosition

            if (xfMs > 100 && player.isPlaying && outgoingItem != null) {
                stopCrossfadeRunnable?.let { mainHandler.removeCallbacks(it) }
                val xfPlayer = getOrCreateCrossfadePlayer(context)
                LokdinNativeBridge.nativeClearCrossfadeBuffer()
                xfPlayer.setMediaItem(outgoingItem, outgoingPos)
                xfPlayer.prepare()
                xfPlayer.play()

                LokdinNativeBridge.nativeTriggerCrossfade(xfMs.toFloat(), crossfadeCurveType)
                LokdinNativeBridge.nativeClearBuffer()
                player.seekToNextMediaItem()
                activeService?.triggerNotificationUpdate()

                val stopTask = Runnable {
                    xfPlayer.pause()
                    xfPlayer.clearMediaItems()
                    LokdinNativeBridge.nativeClearCrossfadeBuffer()
                }
                stopCrossfadeRunnable = stopTask
                mainHandler.postDelayed(stopTask, xfMs.toLong() + 300L)
            } else {
                LokdinNativeBridge.nativeClearBuffer()
                player.seekToNextMediaItem()
                activeService?.triggerNotificationUpdate()
            }
        }

        fun skipPrevious(context: Context) = runOnMain {
            val player = getOrCreatePlayer(context)
            if (player.hasPreviousMediaItem()) {
                LokdinNativeBridge.nativeClearBuffer()
                player.seekToPreviousMediaItem()
                activeService?.triggerNotificationUpdate()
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