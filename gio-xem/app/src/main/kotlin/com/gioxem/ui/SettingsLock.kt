package com.gioxem.ui

import android.accessibilityservice.AccessibilityService
import android.annotation.SuppressLint
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.view.ContextThemeWrapper
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import com.gioxem.R
import com.gioxem.SettingsGuard
import com.gioxem.Store

/** Bàn phím PIN che Cài đặt máy và hộp thoại gỡ ứng dụng. */
class SettingsLock(private val service: AccessibilityService) {
    private val main = Handler(Looper.getMainLooper())
    private val wm = service.getSystemService(WindowManager::class.java)
    private var root: View? = null
    private var leaving = false
    private var shownAt = 0L

    /** Bấm Home. Cần thêm tin này vì khi phía dưới chỉ là hộp thoại gỡ ứng dụng, màn hình chính không tạo sự kiện nào. */
    private val homeKey = object : BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) { if (i.getStringExtra("reason") == "homekey") leave() }
    }

    /** Dưới Android 13 không có cờ NOT_EXPORTED. Ứng dụng khác gửi giả tin bấm Home thì cũng chỉ đưa máy về màn hình chính. */
    @SuppressLint("UnspecifiedRegisterReceiverFlag")
    fun show() {
        leaving = false
        main.removeCallbacksAndMessages(null)
        if (root != null) return
        val c = ContextThemeWrapper(service, R.style.AppTheme)
        val pad = PinPad(c, "Cần mã PIN của ba mẹ", ::leave) { pin ->
            Store.get(c).checkPin(pin) ?: run { SettingsGuard.pass(); main.post { hide() }; null }
        }
        val content = LinearLayout(c).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(c.dp(28), c.dp(24), c.dp(28), c.dp(24))
            addView(pad)
        }
        val scroll = ScrollView(c).apply { isFillViewport = true; addView(content, FrameLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT)) }
        val v = OverlayRoot(c, scroll, ::leave) { pad }
        try {
            wm.addView(v, fullScreen(WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY))
            root = v
            shownAt = SystemClock.elapsedRealtime()
            @Suppress("DEPRECATION") val home = IntentFilter(Intent.ACTION_CLOSE_SYSTEM_DIALOGS)
            if (Build.VERSION.SDK_INT >= 33) service.registerReceiver(homeKey, home, Context.RECEIVER_NOT_EXPORTED)
            else service.registerReceiver(homeKey, home)
            pad.focus()
        } catch (e: RuntimeException) { // dịch vụ vừa bị tắt
            Log.w("GioXem", "settings lock: $e")
        }
    }

    /** Không nhập PIN: về màn hình chính trước rồi mới bỏ lớp che, để Cài đặt không lộ ra. */
    fun leave() {
        if (root == null || leaving) return
        leaving = true
        service.performGlobalAction(AccessibilityService.GLOBAL_ACTION_HOME)
        main.postDelayed({ hide() }, 700)
    }

    /** Bấm Home khi đang hỏi PIN. Bỏ qua sự kiện đến muộn của màn hình chính ngay lúc vừa mở Cài đặt. */
    fun homePressed() {
        if (root != null && SystemClock.elapsedRealtime() - shownAt > 1000) leave()
    }

    fun hide() {
        main.removeCallbacksAndMessages(null)
        leaving = false
        val v = root ?: return
        root = null
        service.unregisterReceiver(homeKey)
        try { wm.removeViewImmediate(v) } catch (e: IllegalArgumentException) { Log.w("GioXem", "settings lock remove: $e") }
    }
}
