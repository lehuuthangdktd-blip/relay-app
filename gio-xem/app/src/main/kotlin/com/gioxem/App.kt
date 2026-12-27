package com.gioxem

import android.app.Application
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.app.UiModeManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.content.res.Configuration
import android.os.Build
import android.util.Log
import com.gioxem.net.Publisher
import com.gioxem.ui.MainActivity

class App : Application() {
    /** Dùng chung để hàng đợi gửi bù không bị hai nơi ghi đè nhau. */
    val publisher by lazy { Publisher(this) }

    override fun onCreate() {
        super.onCreate()
        if (Build.VERSION.SDK_INT >= 26) getSystemService(NotificationManager::class.java).createNotificationChannels(listOf(
            NotificationChannel(CH_ALERT, "Báo hết giờ xem", NotificationManager.IMPORTANCE_HIGH).apply { enableVibration(true) },
            NotificationChannel(CH_SERVICE, "Chạy nền", NotificationManager.IMPORTANCE_MIN).apply { setShowBadge(false) },
        ))
        startForRole(this)
    }

    companion object {
        const val CH_ALERT = "alert"
        const val CH_SERVICE = "service"

        fun isTv(c: Context) =
            c.getSystemService(UiModeManager::class.java).currentModeType == Configuration.UI_MODE_TYPE_TELEVISION

        fun startForRole(c: Context) {
            val store = Store.get(c)
            val service = when (store.role) {
                Role.CHILD -> if (store.hasPin) GuardService::class.java else return
                Role.PARENT -> ParentService::class.java
                Role.NONE -> return
            }
            try {
                val i = Intent(c, service)
                if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i) else c.startService(i)
            } catch (e: IllegalStateException) {
                // Android 12+ có thể từ chối khi ứng dụng ở nền. Dịch vụ sẽ chạy lại khi mở ứng dụng hoặc khởi động máy.
                Log.w("GioXem", "startForRole: $e")
            }
        }

        fun builder(c: Context, channel: String): Notification.Builder =
            @Suppress("DEPRECATION")
            (if (Build.VERSION.SDK_INT >= 26) Notification.Builder(c, channel) else Notification.Builder(c))
                .setSmallIcon(R.drawable.ic_stat)
                .setColor(0xFF1B2D49.toInt())

        fun openApp(c: Context): PendingIntent = PendingIntent.getActivity(
            c, 0, Intent(c, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

        fun goForeground(s: Service, id: Int, text: String) {
            val n = builder(s, CH_SERVICE).setContentTitle("Giờ Xem").setContentText(text)
                .setContentIntent(openApp(s)).setOngoing(true).build()
            if (Build.VERSION.SDK_INT >= 34) s.startForeground(id, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
            else s.startForeground(id, n)
        }
    }
}

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) = App.startForRole(c)
}
