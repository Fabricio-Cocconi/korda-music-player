package com.fabriciococconi.korda

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.OpenableColumns
import android.view.HapticFeedbackConstants
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest

class MainActivity : ComponentActivity() {

    private lateinit var server: KordaLocalServer
    private lateinit var webView: WebView
    private var pendingPickId: String? = null
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var pendingBackupExportId: String? = null
    private var pendingBackupExportJson: String? = null
    private var pendingBackupImportId: String? = null

    private val createBackupLauncher = registerForActivityResult(
        ActivityResultContracts.CreateDocument("application/json"),
    ) { uri: Uri? ->
        val cbId = pendingBackupExportId
        val json = pendingBackupExportJson
        pendingBackupExportId = null
        pendingBackupExportJson = null
        if (cbId == null) return@registerForActivityResult
        var ok = false
        var canceled = false
        if (uri == null) {
            canceled = true
        } else if (json != null) {
            ok = try {
                contentResolver.openOutputStream(uri)?.use { out ->
                    out.write(json.toByteArray(Charsets.UTF_8))
                }
                true
            } catch (_: Exception) {
                false
            }
        }
        val jsCall = "window.__kordaOnBackupExport && window.__kordaOnBackupExport(${JSONObject.quote(cbId)}, $ok, $canceled)"
        webView.post { webView.evaluateJavascript(jsCall, null) }
    }

    private val openBackupLauncher = registerForActivityResult(
        ActivityResultContracts.OpenDocument(),
    ) { uri: Uri? ->
        val cbId = pendingBackupImportId
        pendingBackupImportId = null
        if (cbId == null) return@registerForActivityResult
        if (uri == null) {
            val jsCall = "window.__kordaOnBackupImport && window.__kordaOnBackupImport(${JSONObject.quote(cbId)}, null, true)"
            webView.post { webView.evaluateJavascript(jsCall, null) }
            return@registerForActivityResult
        }
        val text = try {
            contentResolver.openInputStream(uri)?.use { ins ->
                ins.readBytes().toString(Charsets.UTF_8)
            }
        } catch (_: Exception) {
            null
        }
        val arg = if (text != null) JSONObject.quote(text) else "null"
        val jsCall = "window.__kordaOnBackupImport && window.__kordaOnBackupImport(${JSONObject.quote(cbId)}, $arg, false)"
        webView.post { webView.evaluateJavascript(jsCall, null) }
    }

    private val openImageLauncher = registerForActivityResult(
        ActivityResultContracts.GetContent(),
    ) { uri: Uri? ->
        val cb = filePathCallback
        filePathCallback = null
        if (cb != null) {
            cb.onReceiveValue(if (uri != null) arrayOf(uri) else null)
        }
    }

    private val backCallback = object : OnBackPressedCallback(false) {
        override fun handleOnBackPressed() {
            webView.post {
                webView.evaluateJavascript("window.__kordaAndroidBack && window.__kordaAndroidBack()", null)
            }
        }
    }

    private val notifPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { _ -> }

    private val openAudioLauncher = registerForActivityResult(
        ActivityResultContracts.OpenMultipleDocuments(),
    ) { uris: List<Uri> ->
        val cbId = pendingPickId ?: return@registerForActivityResult
        pendingPickId = null
        val arr = JSONArray()
        for (uri in uris) {
            try {
                contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
            } catch (_: Exception) {
            }
            arr.put(extractTrackMeta(uri))
        }
        val jsCall = "window.__kordaOnFilesPicked && window.__kordaOnFilesPicked(${JSONObject.quote(cbId)}, ${JSONObject.quote(arr.toString())})"
        webView.post { webView.evaluateJavascript(jsCall, null) }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        window.statusBarColor = Color.parseColor("#050811")
        window.navigationBarColor = Color.parseColor("#050811")

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                notifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }

        server = KordaLocalServer(applicationContext)
        val port = server.start()

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#050811"))
            isVerticalScrollBarEnabled = false
            isHorizontalScrollBarEnabled = false
            overScrollMode = WebView.OVER_SCROLL_NEVER
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                mediaPlaybackRequiresUserGesture = false
                allowFileAccess = false
                mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            }
            addJavascriptInterface(KordaJsBridge(), "__KORDA_ANDROID__")
            webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(
                    webView: WebView?,
                    filePathCallback: ValueCallback<Array<Uri>>?,
                    fileChooserParams: FileChooserParams?,
                ): Boolean {
                    this@MainActivity.filePathCallback?.onReceiveValue(null)
                    this@MainActivity.filePathCallback = filePathCallback
                    return try {
                        openImageLauncher.launch("image/*")
                        true
                    } catch (_: Exception) {
                        this@MainActivity.filePathCallback = null
                        false
                    }
                }
            }
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                    val u = request?.url ?: return false
                    if (u.host == "127.0.0.1" || u.host == "localhost") return false
                    if (u.scheme == "https") {
                        startActivity(Intent(Intent.ACTION_VIEW, u))
                        return true
                    }
                    return false
                }
            }
        }

        KordaMediaBus.actionListener = { action ->
            if (::webView.isInitialized) {
                webView.post {
                    webView.evaluateJavascript("window.__kordaMediaKey && window.__kordaMediaKey(${JSONObject.quote(action)})", null)
                }
            }
        }
        KordaMediaBus.seekListener = { posMs ->
            if (::webView.isInitialized) {
                webView.post {
                    webView.evaluateJavascript("window.__kordaMediaSeek && window.__kordaMediaSeek($posMs)", null)
                }
            }
        }

        onBackPressedDispatcher.addCallback(this, backCallback)
        setContentView(webView)
        webView.loadUrl("http://127.0.0.1:$port/?token=${server.token}")
    }

    override fun onDestroy() {
        KordaMediaBus.actionListener = null
        KordaMediaBus.seekListener = null
        try {
            stopService(Intent(this, KordaMediaService::class.java))
        } catch (_: Exception) {
        }
        if (::server.isInitialized) server.stop()
        super.onDestroy()
    }

    private fun extractTrackMeta(uri: Uri): JSONObject {
        val uriStr = uri.toString()
        val key = sha1Short(uriStr)
        var title = queryDisplayName(uri)?.substringBeforeLast('.') ?: "Pista local"
        var artist = "Biblioteca Teléfono"
        var album: String? = null
        var durationMs: Long? = null

        val mmr = MediaMetadataRetriever()
        try {
            mmr.setDataSource(this, uri)
            mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE)?.trim()?.takeIf { it.isNotEmpty() }?.let { title = it }
            mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST)?.trim()?.takeIf { it.isNotEmpty() }?.let { artist = it }
            mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM)?.trim()?.takeIf { it.isNotEmpty() }?.let { album = it }
            mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull()?.let { durationMs = it }
        } catch (_: Exception) {
        } finally {
            try {
                mmr.release()
            } catch (_: Exception) {
            }
        }

        val artistsArr = JSONArray().put(JSONObject().put("name", artist))
        return JSONObject().apply {
            put("id", "local|$key")
            put("source", "local")
            put("providerKey", key)
            put("environment", "LOCAL")
            put("title", title)
            put("artists", artistsArr)
            put("artistDisplay", artist)
            if (album != null) put("albumTitle", album)
            if (durationMs != null && durationMs > 0) put("durationMs", durationMs)
            put("kind", "SONG")
            put("localPath", uriStr)
            put("quality", JSONObject().put("codec", detectCodecFromMime(contentResolver.getType(uri))))
        }
    }

    private fun queryDisplayName(uri: Uri): String? {
        return try {
            contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
                if (cursor.moveToFirst()) cursor.getString(0) else null
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun detectCodecFromMime(mime: String?): String {
        val m = (mime ?: "").lowercase()
        return when {
            m.contains("flac") -> "FLAC"
            m.contains("opus") -> "OPUS"
            m.contains("ogg") || m.contains("vorbis") -> "OGG"
            m.contains("mp4") || m.contains("aac") || m.contains("m4a") -> "AAC"
            m.contains("wav") -> "WAV"
            m.contains("mpeg") || m.contains("mp3") -> "MP3"
            else -> "UNKNOWN"
        }
    }

    private fun sha1Short(text: String): String {
        val digest = MessageDigest.getInstance("SHA-1").digest(text.toByteArray(Charsets.UTF_8))
        return digest.joinToString("") { "%02x".format(it) }.take(14)
    }

    inner class KordaJsBridge {
        private val stateFile: File get() = File(filesDir, "korda-state.json")

        @JavascriptInterface
        fun readState(): String {
            return try {
                if (stateFile.exists()) stateFile.readText(Charsets.UTF_8) else ""
            } catch (_: Exception) {
                ""
            }
        }

        @JavascriptInterface
        fun writeState(json: String): Boolean {
            return try {
                val tmp = File(filesDir, "korda-state.json.tmp")
                tmp.writeText(json, Charsets.UTF_8)
                tmp.renameTo(stateFile)
                true
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun hapticTick() {
            webView.post {
                webView.performHapticFeedback(
                    HapticFeedbackConstants.CLOCK_TICK,
                    HapticFeedbackConstants.FLAG_IGNORE_GLOBAL_SETTING,
                )
            }
        }

        @JavascriptInterface
        fun openExternal(rawUrl: String) {
            try {
                val uri = Uri.parse(rawUrl)
                if (uri.scheme == "https") {
                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                }
            } catch (_: Exception) {
            }
        }

        @JavascriptInterface
        fun setCanGoBack(can: Boolean) {
            runOnUiThread {
                backCallback.isEnabled = can
            }
        }

        @JavascriptInterface
        fun pickAudioFiles(cbId: String) {
            runOnUiThread {
                pendingPickId = cbId
                openAudioLauncher.launch(arrayOf("audio/*"))
            }
        }

        @JavascriptInterface
        fun exportBackupFile(cbId: String, fileName: String, json: String) {
            runOnUiThread {
                pendingBackupExportId = cbId
                pendingBackupExportJson = json
                createBackupLauncher.launch(fileName)
            }
        }

        @JavascriptInterface
        fun importBackupFile(cbId: String) {
            runOnUiThread {
                pendingBackupImportId = cbId
                openBackupLauncher.launch(arrayOf("application/json", "text/plain", "*/*"))
            }
        }

        @JavascriptInterface
        fun updateMediaNotification(
            title: String,
            artist: String,
            artworkUrl: String,
            isPlaying: Boolean,
            positionMs: Long,
            durationMs: Long,
        ) {
            try {
                val intent = Intent(this@MainActivity, KordaMediaService::class.java).apply {
                    action = KordaMediaService.ACTION_UPDATE
                    putExtra(KordaMediaService.EXTRA_TITLE, title)
                    putExtra(KordaMediaService.EXTRA_ARTIST, artist)
                    putExtra(KordaMediaService.EXTRA_ARTWORK, artworkUrl)
                    putExtra(KordaMediaService.EXTRA_PLAYING, isPlaying)
                    putExtra(KordaMediaService.EXTRA_POSITION, positionMs)
                    putExtra(KordaMediaService.EXTRA_DURATION, durationMs)
                }
                if (isPlaying) {
                    ContextCompat.startForegroundService(this@MainActivity, intent)
                } else {
                    startService(intent)
                }
            } catch (_: Exception) {
            }
        }
    }
}
