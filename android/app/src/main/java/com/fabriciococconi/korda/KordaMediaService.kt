package com.fabriciococconi.korda

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.support.v4.media.MediaMetadataCompat
import android.support.v4.media.session.MediaSessionCompat
import android.support.v4.media.session.PlaybackStateCompat
import androidx.core.app.NotificationCompat
import androidx.media.app.NotificationCompat.MediaStyle
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

object KordaMediaBus {
    @Volatile
    var actionListener: ((String) -> Unit)? = null

    @Volatile
    var seekListener: ((Long) -> Unit)? = null
}

class KordaMediaService : Service() {

    companion object {
        const val CHANNEL_ID = "korda_playback"
        const val NOTIF_ID = 1001
        const val ACTION_UPDATE = "com.fabriciococconi.korda.ACTION_UPDATE"
        const val ACTION_PREV = "com.fabriciococconi.korda.ACTION_PREV"
        const val ACTION_TOGGLE = "com.fabriciococconi.korda.ACTION_TOGGLE"
        const val ACTION_NEXT = "com.fabriciococconi.korda.ACTION_NEXT"
        const val EXTRA_TITLE = "title"
        const val EXTRA_ARTIST = "artist"
        const val EXTRA_ARTWORK = "artwork"
        const val EXTRA_PLAYING = "playing"
        const val EXTRA_POSITION = "position"
        const val EXTRA_DURATION = "duration"
    }

    private lateinit var mediaSession: MediaSessionCompat
    private lateinit var notifManager: NotificationManager
    private var wakeLock: PowerManager.WakeLock? = null
    private val imgExecutor = Executors.newSingleThreadExecutor()

    private var curTitle = "KORDA"
    private var curArtist = "Listo para reproducir"
    private var curArtUrl = ""
    private var curBitmap: Bitmap? = null
    private var curPlaying = false
    private var curPositionMs = 0L
    private var curDurationMs = 0L

    override fun onCreate() {
        super.onCreate()
        notifManager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        ensureChannel()

        mediaSession = MediaSessionCompat(this, "KordaMediaSession").apply {
            setCallback(object : MediaSessionCompat.Callback() {
                override fun onPlay() {
                    KordaMediaBus.actionListener?.invoke("PLAY_PAUSE")
                }

                override fun onPause() {
                    KordaMediaBus.actionListener?.invoke("PLAY_PAUSE")
                }

                override fun onSkipToNext() {
                    KordaMediaBus.actionListener?.invoke("NEXT")
                }

                override fun onSkipToPrevious() {
                    KordaMediaBus.actionListener?.invoke("PREVIOUS")
                }

                override fun onSeekTo(pos: Long) {
                    KordaMediaBus.seekListener?.invoke(pos)
                }
            })
            isActive = true
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_PREV -> KordaMediaBus.actionListener?.invoke("PREVIOUS")
            ACTION_TOGGLE -> KordaMediaBus.actionListener?.invoke("PLAY_PAUSE")
            ACTION_NEXT -> KordaMediaBus.actionListener?.invoke("NEXT")
            ACTION_UPDATE -> {
                curTitle = intent.getStringExtra(EXTRA_TITLE)?.takeIf { it.isNotBlank() } ?: "KORDA"
                curArtist = intent.getStringExtra(EXTRA_ARTIST)?.takeIf { it.isNotBlank() } ?: "Artista"
                val newArt = intent.getStringExtra(EXTRA_ARTWORK) ?: ""
                curPlaying = intent.getBooleanExtra(EXTRA_PLAYING, false)
                curPositionMs = intent.getLongExtra(EXTRA_POSITION, 0L)
                curDurationMs = intent.getLongExtra(EXTRA_DURATION, 0L)

                if (newArt != curArtUrl) {
                    curArtUrl = newArt
                    curBitmap = null
                    if (newArt.startsWith("https://")) {
                        fetchArtworkAsync(newArt)
                    }
                }
                publishNotification()
            }
        }
        return START_NOT_STICKY
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        releaseWakeLock()
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE)
            } else {
                @Suppress("DEPRECATION")
                stopForeground(true)
            }
            notifManager.cancel(NOTIF_ID)
        } catch (_: Exception) {
        }
        stopSelf()
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        releaseWakeLock()
        imgExecutor.shutdownNow()
        if (::mediaSession.isInitialized) {
            mediaSession.isActive = false
            mediaSession.release()
        }
        super.onDestroy()
    }

    private fun acquireWakeLock() {
        try {
            if (wakeLock == null) {
                val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Korda::PlaybackWakeLock").apply {
                    setReferenceCounted(false)
                }
            }
            wakeLock?.acquire(15 * 60 * 1000L)
        } catch (_: Exception) {
        }
    }

    private fun releaseWakeLock() {
        try {
            if (wakeLock?.isHeld == true) {
                wakeLock?.release()
            }
        } catch (_: Exception) {
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val ch = NotificationChannel(
                CHANNEL_ID,
                "Reproducción de KORDA",
                NotificationManager.IMPORTANCE_LOW,
            ).apply {
                description = "Controles del reproductor KORDA en notificaciones y pantalla de bloqueo"
                setShowBadge(false)
            }
            notifManager.createNotificationChannel(ch)
        }
    }

    private fun fetchArtworkAsync(url: String) {
        imgExecutor.execute {
            try {
                val conn = (URL(url).openConnection() as HttpURLConnection).apply {
                    connectTimeout = 6000
                    readTimeout = 8000
                    instanceFollowRedirects = true
                }
                try {
                    if (conn.responseCode in 200..299) {
                        val bmp = conn.inputStream.use { BitmapFactory.decodeStream(it) }
                        if (bmp != null && curArtUrl == url) {
                            curBitmap = bmp
                            publishNotification()
                        }
                    }
                } finally {
                    conn.disconnect()
                }
            } catch (_: Exception) {
            }
        }
    }

    private fun publishNotification() {
        val state = if (curPlaying) PlaybackStateCompat.STATE_PLAYING else PlaybackStateCompat.STATE_PAUSED
        val speed = if (curPlaying) 1.0f else 0.0f
        val actions = PlaybackStateCompat.ACTION_PLAY or
            PlaybackStateCompat.ACTION_PAUSE or
            PlaybackStateCompat.ACTION_PLAY_PAUSE or
            PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS or
            PlaybackStateCompat.ACTION_SKIP_TO_NEXT or
            PlaybackStateCompat.ACTION_SEEK_TO

        mediaSession.setPlaybackState(
            PlaybackStateCompat.Builder()
                .setActions(actions)
                .setState(state, curPositionMs, speed)
                .build(),
        )

        val metaBuilder = MediaMetadataCompat.Builder()
            .putString(MediaMetadataCompat.METADATA_KEY_TITLE, curTitle)
            .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, curArtist)
        if (curDurationMs > 0) {
            metaBuilder.putLong(MediaMetadataCompat.METADATA_KEY_DURATION, curDurationMs)
        }
        curBitmap?.let { metaBuilder.putBitmap(MediaMetadataCompat.METADATA_KEY_ALBUM_ART, it) }
        mediaSession.setMetadata(metaBuilder.build())

        val openAppIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val prevPending = serviceActionPending(1, ACTION_PREV)
        val togglePending = serviceActionPending(2, ACTION_TOGGLE)
        val nextPending = serviceActionPending(3, ACTION_NEXT)

        val builder = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_korda)
            .setContentTitle(curTitle)
            .setContentText(curArtist)
            .setContentIntent(openAppIntent)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setOngoing(curPlaying)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .addAction(android.R.drawable.ic_media_previous, "Anterior", prevPending)
            .addAction(
                if (curPlaying) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play,
                if (curPlaying) "Pausar" else "Reproducir",
                togglePending,
            )
            .addAction(android.R.drawable.ic_media_next, "Siguiente", nextPending)
            .setStyle(
                MediaStyle()
                    .setMediaSession(mediaSession.sessionToken)
                    .setShowActionsInCompactView(0, 1, 2),
            )

        curBitmap?.let { builder.setLargeIcon(it) }
        val notif: Notification = builder.build()

        try {
            if (curPlaying) {
                acquireWakeLock()
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
                } else {
                    startForeground(NOTIF_ID, notif)
                }
            } else {
                releaseWakeLock()
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    stopForeground(STOP_FOREGROUND_DETACH)
                }
                notifManager.notify(NOTIF_ID, notif)
            }
        } catch (_: Exception) {
        }
    }

    private fun serviceActionPending(reqCode: Int, action: String): PendingIntent {
        val intent = Intent(this, KordaMediaService::class.java).apply { this.action = action }
        return PendingIntent.getService(
            this,
            reqCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }
}
