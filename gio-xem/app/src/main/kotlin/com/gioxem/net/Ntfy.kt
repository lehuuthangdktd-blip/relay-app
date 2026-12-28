package com.gioxem.net

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import com.gioxem.BuildConfig
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

private const val TAG = "GioXem"

/** Android mặc định gửi kèm kiểu máy và phiên bản hệ điều hành trong User-Agent, nên thay bằng một tên chung. */
private fun connect(path: String) = (URL("${BuildConfig.NTFY_URL}/$path").openConnection() as HttpURLConnection).apply {
    setRequestProperty("User-Agent", "app")
    connectTimeout = 15_000
}

/** Giờ chuẩn lấy từ máy chủ, để trẻ chỉnh đồng hồ trên máy cũng không được thêm giờ. */
object Clock {
    @Volatile private var offset: Long? = null

    fun sync(serverSec: Long) {
        val measured = serverSec * 1000 - SystemClock.elapsedRealtime()
        // Thời gian máy chủ làm tròn đến giây, chỉ cập nhật khi lệch đáng kể.
        val cur = offset
        if (cur == null || kotlin.math.abs(cur - measured) > 5000) offset = measured
    }

    fun now(): Long = offset?.let { it + SystemClock.elapsedRealtime() } ?: System.currentTimeMillis()
}

/** Gửi tin. Tin quan trọng (keep) được lưu lại và gửi bù khi có mạng. */
class Publisher(ctx: Context) {
    private val prefs = ctx.getSharedPreferences("outbox", Context.MODE_PRIVATE)
    private val exec = Executors.newSingleThreadScheduledExecutor()
    private val queue = ArrayList<Pair<String, String>>()
    private var retrying = false

    init {
        val a = JSONArray(prefs.getString("q", "[]"))
        for (i in 0 until a.length()) a.getJSONArray(i).let { queue.add(it.getString(0) to it.getString(1)) }
        exec.execute { flush() }
    }

    fun send(topic: String, body: String, keep: Boolean) = exec.execute {
        if (keep) {
            queue.add(topic to body)
            while (queue.size > 30) queue.removeAt(0)
            save()
            flush()
        } else if (!post(topic, body)) {
            // Lỗi mạng thoáng qua mà bỏ luôn thì điện thoại ba mẹ báo nhầm là máy kia chưa phản hồi.
            exec.schedule({ post(topic, body) }, 3, TimeUnit.SECONDS)
        }
    }

    private fun flush() {
        while (queue.isNotEmpty()) {
            val (t, b) = queue.first()
            if (!post(t, b)) {
                if (!retrying) {
                    retrying = true
                    exec.schedule({ retrying = false; flush() }, 20, TimeUnit.SECONDS)
                }
                return
            }
            queue.removeAt(0)
            save()
        }
    }

    private fun save() {
        val a = JSONArray()
        queue.forEach { a.put(JSONArray().put(it.first).put(it.second)) }
        prefs.edit().putString("q", a.toString()).commit()
    }

    private fun post(topic: String, body: String): Boolean = try {
        val c = connect(topic)
        try {
            c.readTimeout = 15_000
            c.requestMethod = "POST"
            c.doOutput = true
            c.setRequestProperty("Firebase", "no")
            c.outputStream.use { it.write(body.toByteArray()) }
            if (c.responseCode != 200) Log.w(TAG, "publish HTTP ${c.responseCode}")
            c.responseCode == 200
        } finally {
            c.disconnect()
        }
    } catch (e: Exception) {
        Log.w(TAG, "publish: $e")
        false
    }
}

/** Giữ một kết nối nhận tin liên tục, tự nối lại và nhận bù tin đã lỡ. Callback chạy trên luồng chính. */
class Subscriber(
    ctx: Context,
    private val topics: List<String>,
    private val onState: (Boolean) -> Unit,
    private val onMessage: (topic: String, body: String) -> Unit,
) {
    private val prefs = ctx.getSharedPreferences("stream", Context.MODE_PRIVATE)
    private val main = Handler(Looper.getMainLooper())
    @Volatile private var running = true
    @Volatile private var conn: HttpURLConnection? = null

    // Lưu mã các tin gần nhất để khởi động lại máy không báo trùng.
    private val seen = LinkedHashSet((prefs.getString("ids", "") ?: "").split(",").filter { it.isNotEmpty() })
    private val thread = Thread({ loop() }, "ntfy").apply { start() }

    fun stop() {
        running = false
        thread.interrupt()
        Thread { conn?.disconnect() }.start()
    }

    private fun loop() {
        var wait = 2_000L
        while (running) {
            try {
                read { wait = 2_000L }
            } catch (e: Exception) {
                if (running) Log.w(TAG, "stream: $e")
            }
            post { onState(false) }
            if (!running) return
            try { Thread.sleep(wait) } catch (e: InterruptedException) { return }
            wait = (wait * 2).coerceAtMost(60_000L)
        }
    }

    private fun read(onOpen: () -> Unit) {
        val last = prefs.getLong("since", 0)
        val since = if (last == 0L) "10m" else last.toString()
        val c = connect("${topics.joinToString(",")}/json?since=$since")
        conn = c
        try {
            // Máy chủ gửi keepalive mỗi 45 giây, quá 2 lần không thấy thì coi như mất kết nối.
            c.readTimeout = 100_000
            if (c.responseCode != 200) throw java.io.IOException("HTTP ${c.responseCode}")
            c.inputStream.bufferedReader().use { r ->
                while (running) {
                    val line = r.readLine() ?: return
                    if (line.isBlank()) continue
                    val j = JSONObject(line)
                    when (j.optString("event")) {
                        "open" -> { Clock.sync(j.getLong("time")); onOpen(); post { onState(true) } }
                        "keepalive" -> Clock.sync(j.getLong("time"))
                        "message" -> if (seen.add(j.getString("id"))) {
                            if (seen.size > 50) seen.remove(seen.first())
                            val ids = seen.joinToString(",")
                            val topic = j.getString("topic")
                            val body = j.optString("message")
                            val time = j.getLong("time")
                            post {
                                onMessage(topic, body)
                                // Ghi mốc sau khi đã xử lý, để tắt máy giữa chừng không mất tin.
                                prefs.edit().putLong("since", maxOf(time, prefs.getLong("since", 0))).putString("ids", ids).apply()
                            }
                        }
                    }
                }
            }
        } finally {
            c.disconnect()
        }
    }

    private fun post(f: () -> Unit) = main.post { if (running) f() }
}
