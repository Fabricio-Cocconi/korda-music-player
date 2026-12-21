package com.fabriciococconi.korda

import android.content.Context
import android.net.Uri
import android.util.Base64
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URL
import java.net.URLDecoder
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import kotlin.math.PI
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

class KordaLocalServer(private val context: Context) {

    data class StreamEntry(val url: String, val userAgent: String, val mimeType: String)

    val token: String = UUID.randomUUID().toString()
    var port: Int = 0
        private set

    private var serverSocket: ServerSocket? = null
    private val pool: ExecutorService = Executors.newCachedThreadPool()
    private val remoteStreams = ConcurrentHashMap<String, StreamEntry>()
    private val localUris = ConcurrentHashMap<String, Uri>()
    private val offlineDir: File = File(context.filesDir, "korda-offline").apply { mkdirs() }
    @Volatile
    private var running = false

    fun start(): Int {
        if (running && port > 0) return port
        val ss = ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"))
        serverSocket = ss
        port = ss.localPort
        running = true
        pool.execute {
            while (running) {
                try {
                    val client = ss.accept()
                    pool.execute { handleClient(client) }
                } catch (_: IOException) {
                    if (!running) break
                }
            }
        }
        return port
    }

    fun stop() {
        running = false
        try {
            serverSocket?.close()
        } catch (_: Exception) {
        }
        pool.shutdownNow()
    }

    private fun handleClient(socket: Socket) {
        socket.use { sock ->
            try {
                sock.soTimeout = 20000
                val input = BufferedInputStream(sock.getInputStream())
                val output = sock.getOutputStream()

                val headerText = readHeaderBlock(input) ?: return
                val lines = headerText.split("\r\n")
                if (lines.isEmpty()) return
                val parts = lines[0].split(" ")
                if (parts.size < 2) return
                val method = parts[0].uppercase()
                val rawTarget = parts[1]
                val path = rawTarget.substringBefore("?")

                val headers = HashMap<String, String>()
                for (i in 1 until lines.size) {
                    val colon = lines[i].indexOf(':')
                    if (colon > 0) {
                        val k = lines[i].substring(0, colon).trim().lowercase()
                        val v = lines[i].substring(colon + 1).trim()
                        headers[k] = v
                    }
                }

                val contentLength = headers["content-length"]?.toIntOrNull() ?: 0
                val reqBody = if (contentLength > 0 && contentLength < 8 * 1024 * 1024) {
                    readExactBytes(input, contentLength)
                } else {
                    ByteArray(0)
                }

                if (method == "OPTIONS") {
                    writeSimpleResponse(output, 204, "text/plain", ByteArray(0))
                    return
                }

                when {
                    path == "/api/http" && method == "POST" -> handleApiHttp(headers, reqBody, output)
                    path == "/api/register-stream" && method == "POST" -> handleRegisterStream(headers, reqBody, output)
                    path == "/api/register-local" && method == "POST" -> handleRegisterLocal(headers, reqBody, output)
                    path == "/api/offline-save" && method == "POST" -> handleOfflineSave(headers, reqBody, output)
                    path == "/api/offline-delete" && method == "POST" -> handleOfflineDelete(headers, reqBody, output)
                    path.startsWith("/stream/offline/") -> {
                        sock.soTimeout = 0
                        handleOfflineStream(method, path.removePrefix("/stream/offline/"), headers, output)
                    }
                    path.startsWith("/stream/remote/") -> {
                        sock.soTimeout = 0
                        handleRemoteStream(method, path.removePrefix("/stream/remote/"), headers, output)
                    }
                    path.startsWith("/stream/demo/") -> {
                        sock.soTimeout = 0
                        handleDemoStream(method, path.removePrefix("/stream/demo/"), headers, output)
                    }
                    path.startsWith("/stream/local/") -> {
                        sock.soTimeout = 0
                        handleLocalStream(method, path.removePrefix("/stream/local/"), headers, output)
                    }
                    else -> serveStatic(path, output)
                }
            } catch (_: Exception) {
                // Socket closed cleanly
            }
        }
    }

    private fun readHeaderBlock(input: BufferedInputStream): String? {
        val baos = ByteArrayOutputStream()
        var state = 0
        while (baos.size() < 65536) {
            val b = input.read()
            if (b == -1) return null
            baos.write(b)
            state = when {
                state == 0 && b == '\r'.code -> 1
                state == 1 && b == '\n'.code -> 2
                state == 2 && b == '\r'.code -> 3
                state == 3 && b == '\n'.code -> {
                    return baos.toString("UTF-8")
                }
                b == '\r'.code -> 1
                else -> 0
            }
        }
        return null
    }

    private fun readExactBytes(input: BufferedInputStream, len: Int): ByteArray {
        val buf = ByteArray(len)
        var offset = 0
        while (offset < len) {
            val n = input.read(buf, offset, len - offset)
            if (n <= 0) break
            offset += n
        }
        return if (offset == len) buf else buf.copyOf(offset)
    }

    private fun handleApiHttp(headers: Map<String, String>, reqBody: ByteArray, output: OutputStream) {
        if (headers["x-korda-token"] != token) {
            writeSimpleResponse(output, 403, "application/json", """{"error":"forbidden"}""".toByteArray())
            return
        }
        val reqJson = JSONObject(String(reqBody, Charsets.UTF_8))
        val targetUrl = reqJson.optString("url", "")
        if (!targetUrl.startsWith("https://")) {
            writeSimpleResponse(output, 400, "application/json", """{"error":"https required"}""".toByteArray())
            return
        }
        val reqMethod = reqJson.optString("method", "GET").uppercase()
        val reqHeaders = reqJson.optJSONObject("headers")
        val bodyText = if (reqJson.has("body") && !reqJson.isNull("body")) reqJson.optString("body") else null

        val conn = (URL(targetUrl).openConnection() as HttpURLConnection).apply {
            requestMethod = reqMethod
            connectTimeout = 9000
            readTimeout = 13000
            instanceFollowRedirects = true
            useCaches = false
            if (reqHeaders != null) {
                val keys = reqHeaders.keys()
                while (keys.hasNext()) {
                    val k = keys.next()
                    setRequestProperty(k, reqHeaders.optString(k))
                }
            }
            if (bodyText != null && reqMethod != "GET" && reqMethod != "HEAD") {
                doOutput = true
                outputStream.use { it.write(bodyText.toByteArray(Charsets.UTF_8)) }
            }
        }

        try {
            val status = conn.responseCode
            val stream = if (status in 200..399) conn.inputStream else conn.errorStream
            val respBytes = stream?.use { it.readBytes() } ?: ByteArray(0)
            val outHeaders = JSONObject()
            conn.headerFields?.forEach { (k, values) ->
                if (k != null && values.isNotEmpty()) {
                    outHeaders.put(k.lowercase(), values.joinToString(", "))
                }
            }
            val result = JSONObject()
                .put("status", status)
                .put("headers", outHeaders)
                .put("bodyBase64", Base64.encodeToString(respBytes, Base64.NO_WRAP))
                .toString()
            writeSimpleResponse(output, 200, "application/json; charset=utf-8", result.toByteArray(Charsets.UTF_8))
        } catch (e: Exception) {
            val err = JSONObject().put("status", 502).put("headers", JSONObject()).put("bodyBase64", "").put("error", e.message).toString()
            writeSimpleResponse(output, 200, "application/json; charset=utf-8", err.toByteArray(Charsets.UTF_8))
        } finally {
            conn.disconnect()
        }
    }

    private fun handleRegisterStream(headers: Map<String, String>, reqBody: ByteArray, output: OutputStream) {
        if (headers["x-korda-token"] != token) {
            writeSimpleResponse(output, 403, "application/json", """{"ok":false}""".toByteArray())
            return
        }
        val json = JSONObject(String(reqBody, Charsets.UTF_8))
        val videoId = json.optString("videoId", "")
        val url = json.optString("url", "")
        val ua = json.optString("userAgent", "Mozilla/5.0")
        val mime = json.optString("mimeType", "audio/webm")
        if (videoId.isNotEmpty() && url.startsWith("https://")) {
            remoteStreams[videoId] = StreamEntry(url, ua, mime)
        }
        writeSimpleResponse(output, 200, "application/json", """{"ok":true}""".toByteArray())
    }

    private fun handleRegisterLocal(headers: Map<String, String>, reqBody: ByteArray, output: OutputStream) {
        if (headers["x-korda-token"] != token) {
            writeSimpleResponse(output, 403, "application/json", """{"ok":false}""".toByteArray())
            return
        }
        val json = JSONObject(String(reqBody, Charsets.UTF_8))
        val key = json.optString("key", "")
        val uriStr = json.optString("uri", "")
        if (key.isNotEmpty() && uriStr.isNotEmpty()) {
            localUris[key] = Uri.parse(uriStr)
        }
        writeSimpleResponse(output, 200, "application/json", """{"ok":true}""".toByteArray())
    }

    private fun safeOfflineKey(rawKey: String): String {
        val clean = rawKey.replace(Regex("[^a-zA-Z0-9_-]"), "_")
        return if (clean.isNotEmpty()) clean.take(64) else UUID.randomUUID().toString()
    }

    private fun handleOfflineSave(headers: Map<String, String>, reqBody: ByteArray, output: OutputStream) {
        if (headers["x-korda-token"] != token) {
            writeSimpleResponse(output, 403, "application/json", """{"ok":false}""".toByteArray())
            return
        }
        val json = JSONObject(String(reqBody, Charsets.UTF_8))
        val key = safeOfflineKey(json.optString("key", ""))
        val url = json.optString("url", "")
        val ua = json.optString("userAgent", "Mozilla/5.0")
        val mime = json.optString("mimeType", "audio/mp4")
        if (!url.startsWith("https://")) {
            writeSimpleResponse(output, 400, "application/json", """{"ok":false,"error":"invalid url"}""".toByteArray())
            return
        }
        val target = File(offlineDir, "$key.bin")
        val tmp = File(offlineDir, "$key.bin.tmp")
        val mimeFile = File(offlineDir, "$key.mime")
        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 10000
            readTimeout = 45000
            instanceFollowRedirects = true
            useCaches = false
            setRequestProperty("User-Agent", ua)
            setRequestProperty("Accept-Encoding", "identity")
        }
        try {
            val status = conn.responseCode
            if (status !in 200..299) {
                val err = JSONObject().put("ok", false).put("error", "HTTP $status").toString()
                writeSimpleResponse(output, 200, "application/json", err.toByteArray(Charsets.UTF_8))
                return
            }
            conn.inputStream.use { ins ->
                FileOutputStream(tmp).use { fos ->
                    copyStream(ins, fos, -1L)
                }
            }
            tmp.renameTo(target)
            mimeFile.writeText(conn.contentType ?: mime, Charsets.UTF_8)
            val res = JSONObject().put("ok", true).put("sizeBytes", target.length()).put("mimeType", conn.contentType ?: mime).toString()
            writeSimpleResponse(output, 200, "application/json", res.toByteArray(Charsets.UTF_8))
        } catch (e: Exception) {
            try {
                if (tmp.exists()) tmp.delete()
            } catch (_: Exception) {
            }
            val err = JSONObject().put("ok", false).put("error", e.message ?: "download failed").toString()
            writeSimpleResponse(output, 200, "application/json", err.toByteArray(Charsets.UTF_8))
        } finally {
            conn.disconnect()
        }
    }

    private fun handleOfflineDelete(headers: Map<String, String>, reqBody: ByteArray, output: OutputStream) {
        if (headers["x-korda-token"] != token) {
            writeSimpleResponse(output, 403, "application/json", """{"ok":false}""".toByteArray())
            return
        }
        val json = JSONObject(String(reqBody, Charsets.UTF_8))
        val key = safeOfflineKey(json.optString("key", ""))
        try {
            File(offlineDir, "$key.bin").delete()
            File(offlineDir, "$key.mime").delete()
        } catch (_: Exception) {
        }
        writeSimpleResponse(output, 200, "application/json", """{"ok":true}""".toByteArray())
    }

    private fun handleOfflineStream(method: String, rawKey: String, headers: Map<String, String>, output: OutputStream) {
        val key = safeOfflineKey(URLDecoder.decode(rawKey, "UTF-8"))
        val file = File(offlineDir, "$key.bin")
        if (!file.exists()) {
            writeSimpleResponse(output, 404, "text/plain", "Offline file missing".toByteArray())
            return
        }
        val mimeFile = File(offlineDir, "$key.mime")
        val mime = try {
            if (mimeFile.exists()) mimeFile.readText(Charsets.UTF_8).trim().ifEmpty { "audio/mp4" } else "audio/mp4"
        } catch (_: Exception) {
            "audio/mp4"
        }
        serveFileWithRange(method, file, mime, headers, output)
    }

    private fun reasonPhrase(status: Int): String = when (status) {
        200 -> "OK"
        204 -> "No Content"
        206 -> "Partial Content"
        400 -> "Bad Request"
        403 -> "Forbidden"
        404 -> "Not Found"
        410 -> "Gone"
        416 -> "Range Not Satisfiable"
        502 -> "Bad Gateway"
        else -> if (status in 200..299) "OK" else "Error"
    }

    private fun handleRemoteStream(method: String, rawKey: String, headers: Map<String, String>, output: OutputStream) {
        val videoId = URLDecoder.decode(rawKey, "UTF-8")
        val entry = remoteStreams[videoId]
        if (entry == null) {
            writeSimpleResponse(output, 404, "text/plain", "Not found".toByteArray())
            return
        }
        val isHead = method == "HEAD"
        val conn = (URL(entry.url).openConnection() as HttpURLConnection).apply {
            requestMethod = if (isHead) "HEAD" else "GET"
            connectTimeout = 9000
            readTimeout = 30000
            instanceFollowRedirects = true
            useCaches = false
            setRequestProperty("User-Agent", entry.userAgent)
            setRequestProperty("Accept-Encoding", "identity")
            headers["range"]?.let { setRequestProperty("Range", it) }
        }
        try {
            val status = conn.responseCode
            val contentType = conn.contentType ?: entry.mimeType
            val contentRange = conn.getHeaderField("Content-Range")
            val contentLength = conn.getHeaderField("Content-Length")

            val sb = StringBuilder()
            sb.append("HTTP/1.1 ").append(status).append(" ").append(reasonPhrase(status)).append("\r\n")
            sb.append("Content-Type: ").append(contentType).append("\r\n")
            sb.append("Accept-Ranges: bytes\r\n")
            sb.append("Cache-Control: no-store\r\n")
            sb.append("Access-Control-Allow-Origin: *\r\n")
            sb.append("Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n")
            sb.append("Access-Control-Allow-Headers: Range, Content-Type, X-Korda-Token\r\n")
            sb.append("Access-Control-Expose-Headers: Content-Length, Content-Range, Accept-Ranges, Content-Type\r\n")
            if (contentRange != null) sb.append("Content-Range: ").append(contentRange).append("\r\n")
            if (contentLength != null) sb.append("Content-Length: ").append(contentLength).append("\r\n")
            sb.append("Connection: close\r\n\r\n")
            output.write(sb.toString().toByteArray(Charsets.US_ASCII))

            if (!isHead) {
                val stream = if (status in 200..399) conn.inputStream else conn.errorStream
                if (stream != null) copyStream(stream, output, -1L)
            }
            output.flush()
        } catch (_: IOException) {
        } finally {
            conn.disconnect()
        }
    }

    private fun handleDemoStream(method: String, rawKey: String, headers: Map<String, String>, output: OutputStream) {
        val key = URLDecoder.decode(rawKey, "UTF-8")
        val freqs = when (key) {
            "korda-tape-01" -> doubleArrayOf(130.81, 196.0, 246.94, 329.63)
            "korda-tape-02" -> doubleArrayOf(146.83, 220.0, 261.63, 349.23)
            "korda-tape-03" -> doubleArrayOf(110.0, 164.81, 220.0, 329.63)
            "korda-tape-04" -> doubleArrayOf(174.61, 220.0, 261.63, 392.0)
            else -> {
                writeSimpleResponse(output, 404, "text/plain", "Unknown demo".toByteArray())
                return
            }
        }
        val demoDir = File(context.cacheDir, "korda-demos").apply { mkdirs() }
        val wavFile = File(demoDir, "$key.wav")
        if (!wavFile.exists()) {
            writeDemoWav(wavFile, freqs)
        }
        serveFileWithRange(method, wavFile, "audio/wav", headers, output)
    }

    private fun handleLocalStream(method: String, rawKey: String, headers: Map<String, String>, output: OutputStream) {
        val key = URLDecoder.decode(rawKey, "UTF-8")
        val uri = localUris[key]
        if (uri == null) {
            writeSimpleResponse(output, 404, "text/plain", "Local track missing".toByteArray())
            return
        }
        val isHead = method == "HEAD"
        val mime = context.contentResolver.getType(uri) ?: "audio/mpeg"
        context.contentResolver.openAssetFileDescriptor(uri, "r")?.use { afd ->
            val total = afd.length
            afd.createInputStream().use { ins ->
                val rangeHeader = headers["range"]
                if (rangeHeader != null && total > 0 && rangeHeader.startsWith("bytes=")) {
                    val spec = rangeHeader.removePrefix("bytes=").split("-")
                    val start = spec.getOrNull(0)?.toLongOrNull() ?: 0L
                    val end = spec.getOrNull(1)?.toLongOrNull()?.let { min(total - 1, it) } ?: (total - 1)
                    val length = max(0L, end - start + 1)
                    val hdr = "HTTP/1.1 206 Partial Content\r\nContent-Type: $mime\r\nAccept-Ranges: bytes\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET, HEAD, OPTIONS\r\nAccess-Control-Expose-Headers: Content-Length, Content-Range, Accept-Ranges, Content-Type\r\nContent-Range: bytes $start-$end/$total\r\nContent-Length: $length\r\nConnection: close\r\n\r\n"
                    output.write(hdr.toByteArray(Charsets.US_ASCII))
                    if (!isHead) {
                        if (start > 0) skipFully(ins, start)
                        copyStream(ins, output, length)
                    }
                } else {
                    val lenHdr = if (total > 0) "Content-Length: $total\r\n" else ""
                    val hdr = "HTTP/1.1 200 OK\r\nContent-Type: $mime\r\nAccept-Ranges: bytes\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET, HEAD, OPTIONS\r\nAccess-Control-Expose-Headers: Content-Length, Content-Range, Accept-Ranges, Content-Type\r\n${lenHdr}Connection: close\r\n\r\n"
                    output.write(hdr.toByteArray(Charsets.US_ASCII))
                    if (!isHead) {
                        copyStream(ins, output, total)
                    }
                }
                output.flush()
            }
        } ?: writeSimpleResponse(output, 404, "text/plain", "Cannot open uri".toByteArray())
    }

    private fun serveFileWithRange(method: String, file: File, mime: String, headers: Map<String, String>, output: OutputStream) {
        val total = file.length()
        val isHead = method == "HEAD"
        val rangeHeader = headers["range"]
        FileInputStream(file).use { fis ->
            if (rangeHeader != null && rangeHeader.startsWith("bytes=")) {
                val spec = rangeHeader.removePrefix("bytes=").split("-")
                val start = spec.getOrNull(0)?.toLongOrNull() ?: 0L
                val end = spec.getOrNull(1)?.toLongOrNull()?.let { min(total - 1, it) } ?: (total - 1)
                val length = max(0L, end - start + 1)
                val hdr = "HTTP/1.1 206 Partial Content\r\nContent-Type: $mime\r\nAccept-Ranges: bytes\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET, HEAD, OPTIONS\r\nAccess-Control-Expose-Headers: Content-Length, Content-Range, Accept-Ranges, Content-Type\r\nContent-Range: bytes $start-$end/$total\r\nContent-Length: $length\r\nConnection: close\r\n\r\n"
                output.write(hdr.toByteArray(Charsets.US_ASCII))
                if (!isHead) {
                    if (start > 0) skipFully(fis, start)
                    copyStream(fis, output, length)
                }
            } else {
                val hdr = "HTTP/1.1 200 OK\r\nContent-Type: $mime\r\nAccept-Ranges: bytes\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET, HEAD, OPTIONS\r\nAccess-Control-Expose-Headers: Content-Length, Content-Range, Accept-Ranges, Content-Type\r\nContent-Length: $total\r\nConnection: close\r\n\r\n"
                output.write(hdr.toByteArray(Charsets.US_ASCII))
                if (!isHead) {
                    copyStream(fis, output, total)
                }
            }
            output.flush()
        }
    }

    private fun serveStatic(rawPath: String, output: OutputStream) {
        val rel = if (rawPath == "/" || rawPath.isEmpty()) "index.html" else rawPath.trimStart('/')
        if (rel.contains("..")) {
            writeSimpleResponse(output, 403, "text/plain", "Forbidden".toByteArray())
            return
        }
        try {
            val bytes = context.assets.open("www/$rel").use { it.readBytes() }
            writeSimpleResponse(output, 200, mimeForPath(rel), bytes)
        } catch (_: Exception) {
            writeSimpleResponse(output, 404, "text/plain", "Not found".toByteArray())
        }
    }

    private fun mimeForPath(p: String): String = when (p.substringAfterLast('.', "").lowercase()) {
        "html" -> "text/html; charset=utf-8"
        "js", "mjs" -> "application/javascript; charset=utf-8"
        "css" -> "text/css; charset=utf-8"
        "svg" -> "image/svg+xml"
        "ttf" -> "font/ttf"
        "png" -> "image/png"
        "jpg", "jpeg" -> "image/jpeg"
        "webp" -> "image/webp"
        "json" -> "application/json; charset=utf-8"
        else -> "application/octet-stream"
    }

    private fun writeSimpleResponse(output: OutputStream, status: Int, contentType: String, body: ByteArray) {
        val msg = reasonPhrase(status)
        val hdr = "HTTP/1.1 $status $msg\r\nContent-Type: $contentType\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET, HEAD, POST, OPTIONS\r\nAccess-Control-Allow-Headers: Content-Type, X-Korda-Token, Range\r\nAccess-Control-Expose-Headers: Content-Length, Content-Range, Accept-Ranges, Content-Type\r\nContent-Length: ${body.size}\r\nConnection: close\r\n\r\n"
        output.write(hdr.toByteArray(Charsets.US_ASCII))
        if (body.isNotEmpty()) output.write(body)
        output.flush()
    }

    private fun skipFully(ins: InputStream, bytesToSkip: Long) {
        var remaining = bytesToSkip
        val scratch = ByteArray(4096)
        while (remaining > 0) {
            val skipped = ins.skip(remaining)
            if (skipped > 0) {
                remaining -= skipped
            } else {
                val read = ins.read(scratch, 0, min(scratch.size.toLong(), remaining).toInt())
                if (read <= 0) break
                remaining -= read
            }
        }
    }

    private fun copyStream(ins: InputStream, out: OutputStream, limitBytes: Long) {
        val buf = ByteArray(16384)
        var left = if (limitBytes > 0) limitBytes else Long.MAX_VALUE
        while (left > 0) {
            val toRead = min(buf.size.toLong(), left).toInt()
            val n = ins.read(buf, 0, toRead)
            if (n <= 0) break
            out.write(buf, 0, n)
            left -= n
        }
    }

    private fun writeDemoWav(target: File, freqs: DoubleArray) {
        val sampleRate = 22050
        val durationSec = 14
        val numSamples = sampleRate * durationSec
        val dataBytes = numSamples * 2
        val header = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN).apply {
            put("RIFF".toByteArray(Charsets.US_ASCII))
            putInt(36 + dataBytes)
            put("WAVE".toByteArray(Charsets.US_ASCII))
            put("fmt ".toByteArray(Charsets.US_ASCII))
            putInt(16)
            putShort(1.toShort())
            putShort(1.toShort())
            putInt(sampleRate)
            putInt(sampleRate * 2)
            putShort(2.toShort())
            putShort(16.toShort())
            put("data".toByteArray(Charsets.US_ASCII))
            putInt(dataBytes)
        }.array()

        val pcm = ByteArray(dataBytes)
        val bb = ByteBuffer.wrap(pcm).order(ByteOrder.LITTLE_ENDIAN)
        for (i in 0 until numSamples) {
            val t = i.toDouble() / sampleRate
            val env = min(1.0, t / 0.28) * min(1.0, (durationSec - t) / 0.45)
            val pulse = 0.74 + 0.26 * sin(2.0 * PI * 1.1 * t)
            var s = 0.0
            for (idx in freqs.indices) {
                s += sin(2.0 * PI * freqs[idx] * t) / (freqs.size * (1.0 + idx * 0.25))
            }
            val valNorm = max(-1.0, min(1.0, s * env * pulse * 0.32))
            bb.putShort((valNorm * 32767.0).roundToInt().toShort())
        }
        FileOutputStream(target).use { fos ->
            fos.write(header)
            fos.write(pcm)
        }
    }
}
