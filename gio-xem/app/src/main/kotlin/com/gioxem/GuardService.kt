package com.gioxem

import android.accessibilityservice.AccessibilityService
import android.app.KeyguardManager
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioManager
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.provider.Settings
import android.view.accessibility.AccessibilityEvent
import com.gioxem.core.Command
import com.gioxem.core.Reason
import com.gioxem.core.Status
import com.gioxem.net.Clock
import com.gioxem.net.Subscriber
import com.gioxem.ui.LockOverlay
import com.gioxem.ui.clock
import com.gioxem.ui.duration

/** Chạy trên tivi hoặc điện thoại của con: đếm giờ, khóa màn hình, báo về điện thoại phụ huynh. */
class GuardService : Service() {
    private val main = Handler(Looper.getMainLooper())
    private val store by lazy { Store.get(this) }
    private val power by lazy { getSystemService(PowerManager::class.java) }
    private val keyguard by lazy { getSystemService(KeyguardManager::class.java) }
    private val audio by lazy { getSystemService(AudioManager::class.java) }
    private val tv by lazy { App.isTv(this) }
    private lateinit var overlay: LockOverlay
    private var sub: Subscriber? = null
    private var lastTick = 0L
    private var lastSave = 0L
    private var dreaming = false
    private val dial = Intent(Intent.ACTION_DIAL).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    private var callPassUntil = 0L
    private var callPassFrom = -CALL_COOLDOWN_MS
    var online = false
        private set

    private val dreams = object : BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) { dreaming = i.action == Intent.ACTION_DREAMING_STARTED }
    }

    private val ticker = object : Runnable {
        override fun run() {
            tick()
            main.postDelayed(this, 1000)
        }
    }

    override fun onBind(i: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        instance = this
        App.goForeground(this, 1, "Đang theo dõi thời gian xem")
        overlay = LockOverlay(this)
        registerReceiver(dreams, IntentFilter().apply {
            addAction(Intent.ACTION_DREAMING_STARTED); addAction(Intent.ACTION_DREAMING_STOPPED)
        })
        val link = store.link
        sub = Subscriber(this, listOf(link.down), { online = it }) { topic, body ->
            val cmd = try { link.open(topic, body)?.let(Command::fromJson) } catch (e: org.json.JSONException) { null }
            if (cmd != null && store.guard.apply(cmd, Clock.now())) changed()
        }
        lastTick = SystemClock.elapsedRealtime()
        main.post(ticker)
    }

    override fun onStartCommand(i: Intent?, flags: Int, id: Int): Int {
        App.goForeground(this, 1, "Đang theo dõi thời gian xem")
        return START_STICKY
    }

    override fun onDestroy() {
        instance = null
        main.removeCallbacksAndMessages(null)
        unregisterReceiver(dreams)
        sub?.stop()
        overlay.hide()
        store.saveGuard()
        super.onDestroy()
    }

    /** Gọi sau khi quy định hoặc số phút thay đổi: lưu, cập nhật màn hình khóa và báo về điện thoại. */
    fun changed() {
        store.saveGuard()
        publish("")
        refresh()
    }

    /** Phụ huynh thao tác tại chỗ sau khi nhập đúng PIN. */
    fun local(type: String, minutes: Int = 0) {
        val now = Clock.now()
        if (store.guard.apply(Command(type, now, minutes), now)) changed()
    }

    private fun publish(event: String) {
        val s = store.guard.status(event, store.deviceName, Clock.now(), canLock(this))
        (application as App).publisher.send(store.link.up, store.link.seal(store.link.up, s.toJson()), keep = event.isNotEmpty())
    }

    private fun active() = power.isInteractive && !dreaming && !keyguard.isKeyguardLocked

    private fun tick() {
        val e = SystemClock.elapsedRealtime()
        // Bỏ qua khoảng máy ngủ, chỉ cộng tối đa 5 giây mỗi nhịp.
        val delta = (e - lastTick).coerceIn(0, 5000)
        lastTick = e
        val event = store.guard.tick(Clock.now(), delta, active())
        if (event != null) {
            store.saveGuard()
            publish(event)
        } else if (e - lastSave > 10_000) {
            lastSave = e
            store.saveGuard()
        }
        if (event == Status.WARN) overlay.banner("Còn ${duration(store.guard.verdict(Clock.now()).remainingSec)} xem")
        refresh()
    }

    private fun refresh() {
        val v = store.guard.verdict(Clock.now())
        if (!v.blocked || !active() || inCall() || SystemClock.elapsedRealtime() < callPassUntil) {
            overlay.hide()
            return
        }
        val r = store.guard.rules
        overlay.show(
            when (v.reason) {
                Reason.WINDOW -> "Giờ được xem: ${clock(r.startMin)} đến ${clock(r.endMin)}"
                Reason.LOCK -> "Ba mẹ đã khóa màn hình"
                else -> "Hôm nay đã xem ${duration(store.guard.day(Clock.now()).usedSec)}"
            },
            canCall = !tv && dial.resolveActivity(packageManager) != null,
        )
    }

    /** Không che màn hình khi điện thoại đang đổ chuông hoặc đang gọi. */
    private fun inCall() = !tv && audio.mode in listOf(
        AudioManager.MODE_RINGTONE, AudioManager.MODE_IN_CALL, AudioManager.MODE_IN_COMMUNICATION)

    /** Mở bàn phím gọi trong 60 giây. Trả về số giây phải chờ nếu vừa dùng xong. */
    fun allowCall(): Int {
        val e = SystemClock.elapsedRealtime()
        val wait = callPassFrom + CALL_COOLDOWN_MS - e
        if (wait > 0) return (wait / 1000).toInt() + 1
        callPassFrom = e
        callPassUntil = e + 60_000
        overlay.hide()
        startActivity(dial)
        return 0
    }

    companion object {
        private const val CALL_COOLDOWN_MS = 180_000L

        fun canLock(c: Context) = LockAccessibilityService.instance != null || Settings.canDrawOverlays(c)

        var instance: GuardService? = null
            private set
    }
}

/**
 * Chỉ dùng để hiện màn hình khóa trên những tivi không có mục cấp quyền "Hiển thị trên ứng dụng khác".
 * Không đọc nội dung màn hình.
 */
class LockAccessibilityService : AccessibilityService() {
    override fun onServiceConnected() {
        instance = this
        App.startForRole(this)
    }

    override fun onAccessibilityEvent(e: AccessibilityEvent?) = Unit
    override fun onInterrupt() = Unit

    override fun onUnbind(i: Intent?): Boolean {
        instance = null
        return super.onUnbind(i)
    }

    companion object {
        var instance: LockAccessibilityService? = null
            private set
    }
}
