package com.gioxem

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.IBinder
import android.os.PowerManager
import com.gioxem.core.Command
import com.gioxem.core.Policy
import com.gioxem.core.Rules
import com.gioxem.core.Status
import com.gioxem.net.Clock
import com.gioxem.net.Subscriber
import com.gioxem.ui.dateTime
import com.gioxem.ui.duration
import com.gioxem.ui.hhmm

/** Chạy trên điện thoại phụ huynh: nhận trạng thái và hiện thông báo khi con hết giờ xem. */
class ParentService : Service() {
    private val store by lazy { Store.get(this) }
    private var sub: Subscriber? = null
    private var topics = emptyList<String>()
    private var wake: PowerManager.WakeLock? = null
    var online = false
        private set

    override fun onBind(i: Intent?): IBinder? = null

    // Giữ CPU để nhận tin khi màn hình tắt, giống cách ứng dụng ntfy làm.
    @SuppressLint("WakelockTimeout")
    override fun onCreate() {
        super.onCreate()
        instance = this
        App.goForeground(this, 2, "Sẵn sàng nhận báo hết giờ xem")
        wake = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "gioxem:nhan-tin").apply { acquire() }
    }

    override fun onStartCommand(i: Intent?, flags: Int, id: Int): Int {
        App.goForeground(this, 2, "Sẵn sàng nhận báo hết giờ xem")
        if (i?.action == ACTION_GRANT) {
            val code = i.getStringExtra("code")
            store.remotes.find { it.link.code == code }?.let { send(this, it, Command.GRANT, 15) }
            getSystemService(NotificationManager::class.java).cancel(code, ALERT_ID)
        }
        resubscribe()
        return START_STICKY
    }

    override fun onDestroy() {
        instance = null
        sub?.stop()
        wake?.release()
        super.onDestroy()
    }

    /** Gọi khi thêm hoặc xóa thiết bị. */
    fun resubscribe() {
        val t = store.remotes.map { it.link.up }
        if (t == topics) return
        topics = t
        sub?.stop()
        online = false
        sub = if (t.isEmpty()) null else Subscriber(this, t, { online = it; onChange?.invoke() }, ::receive)
    }

    private fun receive(topic: String, body: String) {
        val r = store.remotes.find { it.link.up == topic } ?: return
        val s = try {
            r.link.open(topic, body)?.let(Status::fromJson)
        } catch (e: Exception) { // JSON sai hoặc enum lạ từ phiên bản khác
            null
        } ?: return
        // Tin gửi bù có thể đến sau tin mới hơn: vẫn báo, nhưng không ghi đè số liệu mới.
        if (s.at >= (r.status?.at ?: 0)) {
            r.status = s
            r.name = s.name
            store.saveRemotes()
        }
        if (s.event.isNotEmpty()) alert(r, s)
        onChange?.invoke()
    }

    private fun alert(r: Remote, s: Status) {
        // Máy kia mất mạng, hôm sau mới gửi bù được: báo hết giờ của hôm trước sẽ bị hiểu nhầm là hôm nay.
        if (s.event != Status.UNPROTECTED && Policy.dayKey(s.at) != Policy.dayKey(Clock.now())) return
        val locked = if (s.canLock) "Màn hình đã khóa lúc ${hhmm(s.at)}." else "Máy KHÔNG khóa được vì thiếu quyền (${hhmm(s.at)}). Kiểm tra lại trên máy đó."
        val (title, text) = when (s.event) {
            Status.WARN -> "${s.name}: còn ${duration(s.remainingSec)}" to "Lúc ${hhmm(s.at)}. Đã xem ${duration(s.usedSec)} trên ${duration(s.limitSec)}."
            Status.EXPIRED -> "${s.name}: đã hết thời gian xem" to "$locked Hôm nay đã xem ${duration(s.usedSec)}."
            Status.WINDOW -> "${s.name}: ngoài giờ được xem" to "$locked Hôm nay đã xem ${duration(s.usedSec)}."
            Status.UNPROTECTED -> "${s.name}: bảo vệ vừa bị tắt" to "Lúc ${dateTime(s.at)}. " +
                (if (s.canLock) "Khóa Cài đặt hoặc chống gỡ ứng dụng không còn bật." else "Màn hình sẽ KHÔNG khóa khi hết giờ.") +
                " Kiểm tra lại trên máy đó."
            else -> return
        }
        val code = r.link.code
        val grant = PendingIntent.getService(this, code.hashCode(),
            Intent(this, ParentService::class.java).setAction(ACTION_GRANT).putExtra("code", code),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        @Suppress("DEPRECATION")
        val n = App.builder(this, App.CH_ALERT).setContentTitle(title).setContentText(text)
            .setStyle(Notification.BigTextStyle().bigText(text))
            .setContentIntent(App.openApp(this)).setAutoCancel(true).setWhen(s.at).setShowWhen(true)
            .setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL)
        // Báo mất bảo vệ là thông báo riêng, để tin "còn 5 phút" đến sau không thay mất nó.
        val off = s.event == Status.UNPROTECTED
        if (!off) n.addAction(Notification.Action.Builder(null as android.graphics.drawable.Icon?, "Thêm 15 phút", grant).build())
        getSystemService(NotificationManager::class.java).notify(code, if (off) OFF_ID else ALERT_ID, n.build())
    }

    companion object {
        private const val ACTION_GRANT = "com.gioxem.GRANT"
        private const val ALERT_ID = 10
        private const val OFF_ID = 11
        var instance: ParentService? = null
            private set

        /** Màn hình đang mở đăng ký để vẽ lại khi có số liệu mới. */
        var onChange: (() -> Unit)? = null

        fun send(c: Context, r: Remote, type: String, minutes: Int = 0, rules: Rules? = null) {
            val cmd = Command(type, Clock.now(), minutes, rules)
            (c.applicationContext as App).publisher.send(r.link.down, r.link.seal(r.link.down, cmd.toJson()), keep = type != Command.ASK)
        }
    }
}
