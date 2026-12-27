package com.gioxem.ui

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.PixelFormat
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.Log
import android.view.ContextThemeWrapper
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import com.gioxem.App
import com.gioxem.GuardService
import com.gioxem.LockAccessibilityService
import com.gioxem.R
import com.gioxem.Store
import com.gioxem.core.Command

/** Màn hình khóa phủ lên mọi ứng dụng khi hết thời gian xem. */
class LockOverlay(private val service: GuardService) {
    private val main = Handler(Looper.getMainLooper())
    private val audio = service.getSystemService(AudioManager::class.java)
    private var root: View? = null
    private var owner: Context? = null
    private var sub: TextView? = null
    private var banner: View? = null
    private val focusListener = AudioManager.OnAudioFocusChangeListener { }
    private val focusRequest by lazy {
        if (Build.VERSION.SDK_INT < 26) null
        else AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).build())
            .setOnAudioFocusChangeListener(focusListener).build()
    }

    /** Nơi được phép vẽ đè: dịch vụ trợ năng nếu đã bật, nếu không thì quyền hiển thị trên ứng dụng khác. */
    private fun host(): Pair<Context, Int>? {
        LockAccessibilityService.instance?.let { return it to WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY }
        if (!Settings.canDrawOverlays(service)) return null
        @Suppress("DEPRECATION")
        return service to if (Build.VERSION.SDK_INT >= 26) WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        else WindowManager.LayoutParams.TYPE_PHONE
    }

    private fun wm(c: Context) = c.getSystemService(Context.WINDOW_SERVICE) as WindowManager

    fun show(detail: String, canCall: Boolean) {
        val h = host()
        if (root != null && owner !== h?.first) hide() // quyền vừa bị tắt hoặc đổi cách hiển thị
        if (root != null) {
            if (sub?.text != detail) sub?.text = detail
            if (audio.isMusicActive) pauseMedia()
            return
        }
        if (h == null) return
        val (ctx, type) = h
        stopPlayback()
        val v = build(ContextThemeWrapper(ctx, R.style.AppTheme), detail, canCall)
        try {
            wm(ctx).addView(v, fullScreen(type))
            root = v
            owner = ctx
        } catch (e: RuntimeException) { // BadTokenException, SecurityException: quyền bị thu hồi đúng lúc này, nhịp sau thử lại
            Log.w("GioXem", "overlay: $e")
        }
    }

    fun hide() {
        val v = root ?: return
        root = null
        sub = null
        remove(v, owner!!)
        owner = null
        @Suppress("DEPRECATION")
        if (Build.VERSION.SDK_INT >= 26) audio.abandonAudioFocusRequest(focusRequest!!) else audio.abandonAudioFocus(focusListener)
    }

    /** Dòng nhắc ngắn phía trên màn hình, không chặn thao tác. */
    fun banner(s: String) {
        val (ctx, type) = host() ?: return
        banner?.let { return }
        val v = ctx.text(s, if (App.isTv(ctx)) 26f else 18f, BG, true).apply {
            background = ctx.shape(ACCENT)
            setPadding(ctx.dp(22), ctx.dp(12), ctx.dp(22), ctx.dp(12))
        }
        val p = WindowManager.LayoutParams(WRAP_CONTENT, WRAP_CONTENT, type,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE, PixelFormat.TRANSLUCENT)
        p.gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
        p.y = ctx.dp(40)
        try { wm(ctx).addView(v, p) } catch (e: RuntimeException) { return }
        banner = v
        main.postDelayed({ remove(v, ctx); banner = null }, 10_000)
    }

    private fun remove(v: View, c: Context) = try {
        wm(c).removeViewImmediate(v)
    } catch (e: IllegalArgumentException) { // hệ thống đã gỡ cùng dịch vụ trợ năng
        Log.w("GioXem", "overlay remove: $e")
    }

    /** Dừng video đang phát và đưa máy về màn hình chính, để không còn tiếng phía sau màn hình khóa. */
    private fun stopPlayback() {
        @Suppress("DEPRECATION")
        if (Build.VERSION.SDK_INT >= 26) audio.requestAudioFocus(focusRequest!!)
        else audio.requestAudioFocus(focusListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN)
        if (audio.isMusicActive) pauseMedia()
        val a11y = LockAccessibilityService.instance
        if (a11y != null) a11y.performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_HOME)
        else service.startActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    private fun pauseMedia() {
        audio.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_MEDIA_PAUSE))
        audio.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_MEDIA_PAUSE))
    }

    private fun build(c: Context, detail: String, canCall: Boolean): View {
        val tv = App.isTv(c)
        val content = LinearLayout(c).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(c.dp(28), c.dp(24), c.dp(28), c.dp(24))
        }
        var pad: PinPad? = null

        fun message() {
            pad = null
            content.removeAllViews()
            content.addView(c.text(c.getString(R.string.lock_title), if (tv) 52f else 34f, ACCENT, true).apply { gravity = Gravity.CENTER })
            content.addView(c.text(c.getString(R.string.lock_message), if (tv) 30f else 22f).apply { gravity = Gravity.CENTER }, lp(MATCH_PARENT, WRAP_CONTENT, c.dp(16)))
            sub = c.text(sub?.text?.toString() ?: detail, if (tv) 20f else 16f, MUTED).apply { gravity = Gravity.CENTER }
            content.addView(sub, lp(MATCH_PARENT, WRAP_CONTENT, c.dp(20)))
            val unlock = c.button("Ba mẹ mở khóa") {
                content.removeAllViews()
                pad = PinPad(c, "Nhập mã PIN của ba mẹ", ::message) { pin ->
                    Store.get(c).checkPin(pin) ?: run { main.post { grantMenu(c, content, ::message) }; null }
                }.also { content.addView(it); it.focus() }
            }
            content.addView(unlock, lp(c.dp(260), WRAP_CONTENT, c.dp(32)))
            if (canCall) {
                lateinit var call: TextView
                call = c.button("Gọi điện") {
                    val wait = service.allowCall()
                    if (wait > 0) call.text = "Gọi điện (chờ $wait giây)"
                }
                content.addView(call, lp(c.dp(260), WRAP_CONTENT, c.dp(10)))
            }
            unlock.requestFocus()
        }

        val scroll = ScrollView(c).apply { isFillViewport = true; addView(content, FrameLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT)) }
        message()
        return OverlayRoot(c, scroll, ::message) { pad }
    }

    private fun grantMenu(c: Context, content: LinearLayout, back: () -> Unit) {
        content.removeAllViews()
        content.addView(c.text("Cho xem thêm", 24f, bold = true).apply { gravity = Gravity.CENTER })
        fun add(label: String, onClick: () -> Unit) =
            c.button(label, onClick = onClick).also { content.addView(it, lp(c.dp(280), WRAP_CONTENT, c.dp(10))) }
        val first = add("Thêm 15 phút") { service.local(Command.GRANT, 15) }
        add("Thêm 30 phút") { service.local(Command.GRANT, 30) }
        add("Thêm 1 giờ") { service.local(Command.GRANT, 60) }
        add("Mở đến hết hôm nay") { service.local(Command.OPEN) }
        add("Quay lại", back)
        first.requestFocus()
    }
}

fun fullScreen(type: Int) = @Suppress("DEPRECATION") WindowManager.LayoutParams(MATCH_PARENT, MATCH_PARENT, type,
    WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or WindowManager.LayoutParams.FLAG_FULLSCREEN, PixelFormat.OPAQUE).apply {
    if (Build.VERSION.SDK_INT >= 28) layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
}

/** Khung phủ kín màn hình: chặn phím Back và nhận phím số trên điều khiển tivi. */
@SuppressLint("ViewConstructor")
class OverlayRoot(c: Context, content: View, private val onBack: () -> Unit, private val pad: () -> PinPad?) : FrameLayout(c) {
    init {
        setBackgroundColor(BG)
        @Suppress("DEPRECATION")
        systemUiVisibility = View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
        addView(content, LayoutParams(MATCH_PARENT, MATCH_PARENT))
    }

    override fun dispatchKeyEvent(e: KeyEvent): Boolean {
        if (e.keyCode == KeyEvent.KEYCODE_BACK) {
            if (e.action == KeyEvent.ACTION_UP) onBack()
            return true
        }
        val p = pad()
        if (p != null && e.action == KeyEvent.ACTION_DOWN && e.keyCode in KeyEvent.KEYCODE_0..KeyEvent.KEYCODE_9) {
            p.press((e.keyCode - KeyEvent.KEYCODE_0).toString())
            return true
        }
        return super.dispatchKeyEvent(e)
    }
}
