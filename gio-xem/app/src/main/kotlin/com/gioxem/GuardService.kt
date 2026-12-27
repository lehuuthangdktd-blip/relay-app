package com.gioxem

import android.app.KeyguardManager
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.provider.Settings
import com.gioxem.core.Command
import com.gioxem.core.Grace
import com.gioxem.core.Protection
import com.gioxem.core.ProtectionWatch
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
    private val calls by lazy { Calls(this) }
    private val talks = Grace<Unit>(TALK_MS)
    private val tv by lazy { App.isTv(this) }
    private lateinit var overlay: LockOverlay
    private var sub: Subscriber? = null
    private var lastTick = 0L
    private var lastSave = 0L
    private var dreaming = false
    private val dial = Intent(Intent.ACTION_DIAL).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    private var callPassUntil = 0L
    private var callPassFrom = -CALL_COOLDOWN_MS
    private val watch by lazy { ProtectionWatch(store.protection) }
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
        checkProtection()
        refresh()
    }

    private fun checkProtection() {
        if (!power.isInteractive) SettingsGuard.endPass()
        // Tắt màn hình hoặc có người gọi đến thì bỏ bàn phím PIN. Cài đặt hiện lại sẽ bị hỏi PIN lần nữa.
        if (!mayAskPin()) LockAccessibilityService.instance?.settingsLock?.leave()
        val now = (if (canLock(this)) Protection.LOCK else 0) or
            (if (LockAccessibilityService.instance != null) Protection.SETTINGS else 0) or
            (if (SettingsGuard.uninstallBlocked(this)) Protection.UNINSTALL else 0)
        val before = watch.saved
        if (watch.check(now, SettingsGuard.passActive())) publish(Status.UNPROTECTED)
        if (watch.saved != before) store.protection = watch.saved
    }

    /**
     * Đang đổ chuông thì không che, để còn nghe máy. Đang gọi thì vẫn hỏi PIN,
     * nếu không con chỉ cần gọi cho bạn là vào được Cài đặt. Hỏi chuông trước active() để nhịp nào cũng được theo dõi.
     */
    fun mayAskPin() = (tv || !calls.ringing()) && active()

    private fun refresh() {
        val v = store.guard.verdict(Clock.now())
        val e = SystemClock.elapsedRealtime()
        // Gọi qua ứng dụng thì được thêm 10 phút kể từ lúc hết giờ. Không giới hạn thì game có nói chuyện sẽ không bao giờ bị khóa.
        val talk = talks.fresh(e, if (v.blocked && !tv && calls.talking()) listOf(Unit) else emptyList())
        if (!v.blocked || !active() || talk || inCall() || e < callPassUntil) {
            overlay.hide()
            return
        }
        LockAccessibilityService.instance?.settingsLock?.hide()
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
    private fun inCall() = !tv && (calls.ringing() || calls.onPhone())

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
        private const val TALK_MS = 600_000L

        fun canLock(c: Context) = LockAccessibilityService.instance != null || Settings.canDrawOverlays(c)

        var instance: GuardService? = null
            private set
    }
}
