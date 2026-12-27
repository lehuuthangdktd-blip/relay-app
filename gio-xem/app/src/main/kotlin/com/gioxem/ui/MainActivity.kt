package com.gioxem.ui

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.app.admin.DevicePolicyManager
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.provider.Settings
import android.text.InputFilter
import android.text.InputType
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.CheckBox
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Toast
import com.gioxem.App
import com.gioxem.Calls
import com.gioxem.GuardService
import com.gioxem.LockAccessibilityService
import com.gioxem.ParentService
import com.gioxem.R
import com.gioxem.Remote
import com.gioxem.Role
import com.gioxem.SettingsGuard
import com.gioxem.Store
import com.gioxem.core.Command
import com.gioxem.core.Link
import com.gioxem.core.Override
import com.gioxem.core.Reason
import com.gioxem.core.Rules
import com.gioxem.net.Clock

class MainActivity : Activity() {
    private val main = Handler(Looper.getMainLooper())
    private val store by lazy { Store.get(this) }
    private val tv by lazy { App.isTv(this) }

    /** Màn hình hiện tại và màn hình quay về khi bấm Back (null: thoát ứng dụng). */
    private var screen: () -> Unit = {}
    private var back: (() -> Unit)? = null

    /** Màn hình chỉ xem được vẽ lại định kỳ, màn hình nhập liệu thì không để tránh mất dữ liệu đang gõ. */
    private var live = false
    private var unlocked = false
    private var lastAsk = 0L
    private var touching = false

    /** Lúc rời ứng dụng để cấp quyền, để quay lại trong 5 phút không phải nhập PIN lần nữa. */
    private var grantingAt = 0L

    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        home()
    }

    override fun onStart() {
        super.onStart()
        App.startForRole(this)
        ParentService.onChange = ::redraw
        if (store.role == Role.PARENT) askAll()
        main.post(object : Runnable {
            override fun run() {
                redraw()
                main.postDelayed(this, 5000)
            }
        })
    }

    /** Không đặt ở onStart: trên tivi, Cài đặt chỉ hiện đè một bên nên khi quay lại ứng dụng không chạy qua onStart. */
    override fun onResume() {
        super.onResume()
        if (unlocked && grantingAt != 0L && SystemClock.elapsedRealtime() - grantingAt > 300_000) { unlocked = false; home() }
        grantingAt = 0
    }

    override fun onStop() {
        super.onStop()
        main.removeCallbacksAndMessages(null)
        ParentService.onChange = null
        // Rời ứng dụng mà không phải để đi cấp quyền: khóa lại ngay, kể cả khi ba mẹ quên bấm Xong.
        if (unlocked && grantingAt == 0L) { unlocked = false; SettingsGuard.endPass(); home() }
    }

    private fun redraw() { if (live && !touching) screen() }

    override fun dispatchTouchEvent(e: MotionEvent): Boolean {
        touching = e.actionMasked != MotionEvent.ACTION_UP && e.actionMasked != MotionEvent.ACTION_CANCEL
        return super.dispatchTouchEvent(e)
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        val b = back
        @Suppress("DEPRECATION")
        if (b != null) b() else super.onBackPressed()
    }

    /** Bản riêng cho điện thoại ba mẹ, không có phần khóa máy. */
    private val parentOnly by lazy { resources.getBoolean(R.bool.parent_only) }

    private fun home() = when {
        parentOnly && (tv || store.role == Role.CHILD) -> wrongFile()
        store.role == Role.NONE -> if (parentOnly) becomeParent() else chooseRole()
        store.role == Role.CHILD -> if (store.hasPin) childHome() else setupPin()
        else -> parentHome()
    }

    // ---------------------------------------------------------------- Khung màn hình

    private fun page(title: String, live: Boolean = false, back: (() -> Unit)? = null, self: () -> Unit, build: LinearLayout.() -> Unit) {
        // Vẽ lại định kỳ: giữ vị trí cuộn và nút đang chọn.
        val redraw = this.live && live && findViewById<View>(SCROLL)?.tag == title
        val old = if (redraw) findViewById<ScrollView>(SCROLL) else null
        val y = old?.scrollY ?: 0
        val focus = if (old == null) -1 else old.getFocusables(View.FOCUS_FORWARD).indexOf(currentFocus)
        this.live = live
        this.back = back
        screen = self
        val col = column().apply {
            setPadding(dp(20), dp(if (tv) 28 else 20), dp(20), dp(28))
            addView(text(title, 26f, bold = true))
            build()
        }
        val sv = ScrollView(this).apply {
            id = SCROLL
            tag = title
            val w = minOf(resources.displayMetrics.widthPixels, dp(600))
            addView(col, FrameLayout.LayoutParams(w, WRAP_CONTENT, Gravity.CENTER_HORIZONTAL))
        }
        setContentView(sv)
        if (y > 0) sv.post { sv.scrollTo(0, y) }
        val f = sv.getFocusables(View.FOCUS_FORWARD)
        if (focus >= 0) f.getOrNull(focus)?.requestFocus() else if (tv) f.firstOrNull { it !is ScrollView && it !is EditText }?.requestFocus()
    }

    private fun <T : View> LinearLayout.gap(v: T, top: Int = 12) = v.also { addView(it, lp(MATCH_PARENT, WRAP_CONTENT, dp(top))) }
    private fun LinearLayout.note(s: String, color: Int = MUTED, top: Int = 8) = gap(text(s, 15f, color), top)
    private fun LinearLayout.section(s: String) = gap(text(s, 18f, bold = true), 26)

    private fun card(build: LinearLayout.() -> Unit) = column().apply {
        background = shape(CARD)
        setPadding(dp(16), dp(14), dp(16), dp(16))
        build()
    }

    private fun toast(s: String) = Toast.makeText(this, s, Toast.LENGTH_LONG).show()

    @SuppressLint("ClickableViewAccessibility")
    private fun field(value: String, hint: String, type: Int) = EditText(this).apply {
        setText(value)
        this.hint = hint
        inputType = type
        isSingleLine = true
        textSize = 18f
        setTextColor(TEXT)
        setHintTextColor(MUTED)
        background = buttonBg(CONTROL)
        setPadding(dp(14), dp(12), dp(14), dp(12))
    }

    private fun confirm(msg: String, yes: String, action: () -> Unit) {
        AlertDialog.Builder(this).setMessage(msg).setPositiveButton(yes) { _, _ -> action() }.setNegativeButton("Không", null).show()
    }

    // ---------------------------------------------------------------- Chọn vai trò

    private fun chooseRole(): Unit = page("Máy này dùng để làm gì?", self = ::chooseRole) {
        note("Điện thoại ba mẹ thì cài file gio-xem-ba-me.apk, rồi ghép nối bằng mã 12 ký tự hiện trên tivi hoặc máy của con.")
        gap(button(if (tv) "Tivi cần giới hạn giờ xem" else "Máy của con, cần giới hạn giờ xem", primary = true) {
            store.role = Role.CHILD
            home()
        }, 22)
        if (!tv) gap(button("Điện thoại của ba mẹ, nhận thông báo", onClick = ::becomeParent))
    }

    private fun becomeParent() {
        store.role = Role.PARENT
        App.startForRole(this)
        requestNotifications()
        home()
    }

    private fun wrongFile(): Unit = page("Cài nhầm file", self = ::wrongFile) {
        note("Bản này chỉ dùng cho điện thoại ba mẹ, không khóa được máy. Hãy cài file gio-xem.apk đè lên, dữ liệu cũ vẫn được giữ.", DANGER)
    }

    private fun requestNotifications() {
        if (Build.VERSION.SDK_INT >= 33) requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
    }

    override fun onRequestPermissionsResult(code: Int, p: Array<out String>, r: IntArray) {
        if (live) screen()
        // Đã từ chối hai lần thì Android không hỏi lại nữa.
        if (code == ASK_CALLS && Calls.permissionMissing(this) && !shouldShowRequestPermissionRationale(Manifest.permission.READ_PHONE_STATE))
            toast("Mở Cài đặt máy, Ứng dụng, Giờ Xem, Quyền, Điện thoại, rồi chọn Cho phép")
    }

    // ---------------------------------------------------------------- Máy của con

    private fun setupPin(first: String? = null) {
        page(if (first == null) "Đặt mã PIN của ba mẹ" else "Nhập lại mã PIN", back = {
            when {
                first != null -> setupPin()
                store.hasPin -> childSettings()
                else -> { store.role = Role.NONE; home() }
            }
        }, self = { setupPin(first) }) {
            note("Mã PIN dùng để mở khóa và đổi cài đặt. Không cho con biết mã này.")
            val pad = PinPad(this@MainActivity, "", null) { pin ->
                when {
                    first == null -> { main.post { setupPin(pin) }; null }
                    pin != first -> "Hai lần nhập không giống nhau"
                    else -> {
                        store.setPin(pin)
                        if (store.deviceName.isEmpty()) store.deviceName = if (tv) "Tivi" else "Điện thoại của con"
                        App.startForRole(this@MainActivity)
                        unlocked = true
                        main.post { childSettings() }
                        null
                    }
                }
            }
            gap(pad, 14)
            pad.post { pad.focus() }
        }
    }

    private fun childHome(): Unit = page(store.deviceName, live = true, self = ::childHome) {
        val now = Clock.now()
        val v = store.guard.verdict(now)
        gap(card {
            addView(text(when {
                v.remainingSec < 0 -> "Hôm nay không giới hạn"
                v.blocked -> "Đã hết thời gian xem"
                else -> "Còn ${duration(v.remainingSec)}"
            }, 30f, ACCENT, true))
            note("Hôm nay đã xem ${duration(store.guard.day(now).usedSec)} trên ${duration(v.limitSec)}")
        }, 18)
        if (!GuardService.canLock(this@MainActivity)) note("Chưa khóa được màn hình vì thiếu quyền. Ba mẹ vào Cài đặt để cấp quyền.", DANGER, 14)
        gap(button("Cài đặt của ba mẹ") { askPin() }, 18)
    }

    private fun askPin(): Unit = page("Cài đặt của ba mẹ", back = ::childHome, self = ::askPin) {
        val pad = PinPad(this@MainActivity, "Nhập mã PIN", ::childHome) { pin ->
            store.checkPin(pin) ?: run { unlocked = true; main.post { childSettings() }; null }
        }
        gap(pad, 14)
        pad.post { pad.focus() }
    }

    private fun childSettings(): Unit = page("Cài đặt", live = true, back = ::leaveSettings, self = ::childSettings) {
        val a11y = LockAccessibilityService.instance != null
        val canLock = GuardService.canLock(this@MainActivity)
        section("1. Quyền khóa màn hình")
        when {
            // Trên điện thoại cần cả quyền này lẫn Hỗ trợ tiếp cận: Android ngắt Hỗ trợ tiếp cận nếu ứng dụng bị bấm "Dừng" trong bảng thông báo.
            if (tv) canLock else Settings.canDrawOverlays(this@MainActivity) -> note("Đã sẵn sàng khóa màn hình khi hết giờ.", OK)
            tv -> {
                note("Chưa có quyền. Chỉ cần bật Hỗ trợ tiếp cận là đủ cho cả mục 1 và mục 2.", DANGER)
                accessibilityButton("Bật Hỗ trợ tiếp cận")
                gap(button("Cách khác: Hiện trên các ứng dụng khác") { openOverlaySettings() })
                note("Đường đi: Cài đặt, Ứng dụng, Quyền truy cập đặc biệt, Hiện trên các ứng dụng khác. Cách này chỉ dùng được cho mục 1.")
            }
            else -> {
                note("Chưa có quyền. Bấm nút dưới, máy hiện danh sách thì chọn Giờ Xem, rồi bật \"Hiện trên các ứng dụng khác\".", DANGER)
                gap(button("Cấp quyền khóa màn hình", primary = true) { openOverlaySettings() })
                restrictedNote()
            }
        }
        if (!tv) { batteryRow(); callRow() }

        section("2. Chống tắt hoặc gỡ ứng dụng")
        when {
            a11y -> note("Đã khóa Cài đặt máy bằng PIN. Nhập đúng PIN thì dùng được trong 5 phút.", OK)
            tv && !canLock -> note("Bật Hỗ trợ tiếp cận ở mục 1 là có luôn phần này.")
            else -> {
                note("Con vẫn mở được Cài đặt máy. Bật Hỗ trợ tiếp cận cho Giờ Xem để máy hỏi PIN khi mở Cài đặt hoặc gỡ ứng dụng.", DANGER)
                accessibilityButton("Bật khóa Cài đặt bằng PIN")
            }
        }
        if (SettingsGuard.canBlockUninstall(this@MainActivity)) {
            if (SettingsGuard.uninstallBlocked(this@MainActivity)) {
                note("Đã chống gỡ ứng dụng.", OK)
                gap(button("Cho phép gỡ ứng dụng") {
                    confirm("Tắt chống gỡ? Sau đó ứng dụng có thể bị gỡ khỏi máy.", "Tắt chống gỡ") {
                        SettingsGuard.pass()
                        getSystemService(DevicePolicyManager::class.java).removeActiveAdmin(SettingsGuard.admin(this@MainActivity))
                        main.postDelayed(::redraw, 500)
                    }
                })
            } else gap(button("Bật chống gỡ ứng dụng") {
                leaveToSettings()
                if (!open(SettingsGuard.blockUninstallIntent(this@MainActivity))) toast("Máy này không hỗ trợ chống gỡ")
            })
        }

        section("3. Ghép với điện thoại ba mẹ")
        note("Mở Giờ Xem trên điện thoại ba mẹ, chọn Thêm thiết bị rồi nhập mã:")
        gap(text(Link.pretty(store.link.code), if (tv) 38f else 30f, ACCENT, true), 6)
        note(if (GuardService.instance?.online == true) "Đã kết nối máy chủ thông báo." else "Đang kết nối máy chủ thông báo. Nếu quá 1 phút chưa xong, kiểm tra mạng của máy.",
            if (GuardService.instance?.online == true) OK else DANGER)

        section("4. Thời gian được xem")
        note(describe(store.guard.rules), TEXT)
        gap(button("Đổi thời gian được xem") {
            editRules(store.guard.rules, ::childSettings) {
                val now = Clock.now()
                store.guard.apply(Command(Command.RULES, now, rules = it), now)
                GuardService.instance?.changed() ?: store.saveGuard()
                childSettings()
            }
        })

        section("5. Khác")
        gap(button("Tên máy: ${store.deviceName}") { rename() })
        gap(button("Đổi mã PIN") { setupPin() })
        gap(button("Xong", onClick = ::leaveSettings), 22)
    }

    private fun leaveSettings() {
        unlocked = false
        SettingsGuard.endPass()
        childHome()
    }

    private fun rename(): Unit = page("Tên máy", back = ::childSettings, self = ::rename) {
        note("Tên này hiện trong thông báo gửi về điện thoại ba mẹ.")
        val f = field(store.deviceName, "Ví dụ: Tivi phòng khách", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES)
        f.filters = arrayOf(InputFilter.LengthFilter(30))
        gap(f, 16)
        gap(button("Lưu", primary = true) {
            val n = f.text.toString().trim()
            if (n.isNotEmpty()) { store.deviceName = n; GuardService.instance?.changed() }
            childSettings()
        })
    }

    private fun open(i: Intent): Boolean = try { startActivity(i); true } catch (e: ActivityNotFoundException) { false } catch (e: SecurityException) { false }

    /** Phần này chỉ vào được sau khi nhập PIN, nên không hỏi lại PIN khi sang Cài đặt máy. */
    private fun leaveToSettings() {
        grantingAt = SystemClock.elapsedRealtime()
        SettingsGuard.pass()
    }

    /** Kèm đường đi trong menu, vì nhiều tivi không cho ứng dụng mở thẳng trang này. */
    private fun LinearLayout.accessibilityButton(label: String) {
        gap(button(label, primary = true) { openAccessibility() })
        note(if (tv) "Đường đi: Cài đặt, Hệ thống (tivi đời cũ: Tùy chọn thiết bị), Hỗ trợ tiếp cận hoặc Trợ năng, chọn \"Giờ Xem: khóa màn hình\" rồi bật."
        else "Trong trang mở ra, chọn \"Giờ Xem: khóa màn hình\" rồi bật công tắc đầu tiên. Không bật phím tắt, vì con có thể dùng phím tắt để tắt lớp khóa này.")
        // Khi còn thiếu quyền ở mục 1 thì hướng dẫn này đã hiện ở trên.
        if (!tv && Settings.canDrawOverlays(this@MainActivity)) restrictedNote()
    }

    /** Android 13 trở lên chặn quyền này với ứng dụng cài từ file, và chỉ hiện mục mở chặn sau khi đã bấm thử một lần. */
    private fun LinearLayout.restrictedNote() {
        if (Build.VERSION.SDK_INT >= 33) note("Nếu máy báo \"Chế độ cài đặt bị hạn chế\": đóng thông báo đó, vào Cài đặt máy, Ứng dụng, Giờ Xem, " +
            "bấm dấu ba chấm góc trên, chọn \"Cho phép các chế độ cài đặt bị hạn chế\", rồi quay lại bật.")
    }

    private fun openOverlaySettings() {
        leaveToSettings()
        if (!open(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName"))) &&
            !open(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION)) && !open(Intent(Settings.ACTION_SETTINGS)))
            toast("Mở Cài đặt của máy, vào Ứng dụng, Quyền truy cập đặc biệt")
        else if (tv) toast("Vào Ứng dụng, Quyền truy cập đặc biệt, Hiện trên các ứng dụng khác")
    }

    private fun openAccessibility() {
        leaveToSettings()
        val name = ComponentName(this, LockAccessibilityService::class.java).flattenToString()
        val direct = open(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).putExtra(":settings:fragment_args_key", name))
        if (!direct) open(Intent(Settings.ACTION_SETTINGS))
        toast(if (direct) "Chọn \"Giờ Xem: khóa màn hình\" rồi bật" else "Vào Hệ thống hoặc Tùy chọn thiết bị, rồi Hỗ trợ tiếp cận")
    }

    // ---------------------------------------------------------------- Quy định, dùng chung cho cả hai máy

    private fun describe(r: Rules): String {
        val days = "Thứ 2 đến thứ 6: ${duration(r.weekdayMin * 60)} mỗi ngày\nThứ 7, Chủ nhật: ${duration(r.weekendMin * 60)} mỗi ngày"
        return days + if (r.windowOn) "\nChỉ xem từ ${clock(r.startMin)} đến ${clock(r.endMin)}" else "\nXem vào giờ nào cũng được"
    }

    private fun editRules(from: Rules, onBack: () -> Unit, onSave: (Rules) -> Unit) {
        var r = from
        fun step(v: Int, d: Int) = (v + d * if (v + (if (d < 0) -1 else 0) < 30) 5 else 15).coerceIn(0, 720)
        fun time(v: Int, d: Int) = (v + d * 15 + 1440) % 1440
        page("Thời gian được xem", back = onBack, self = { editRules(r, onBack, onSave) }) {
            gap(card {
                addView(stepper("Thứ 2 đến thứ 6", { duration(r.weekdayMin * 60) }) { r = r.copy(weekdayMin = step(r.weekdayMin, it)) })
                gap(stepper("Thứ 7, Chủ nhật", { duration(r.weekendMin * 60) }) { r = r.copy(weekendMin = step(r.weekendMin, it)) })
            }, 18)
            val window = card {
                addView(stepper("Xem từ", { clock(r.startMin) }) { r = r.copy(startMin = time(r.startMin, it)) })
                gap(stepper("Đến", { clock(r.endMin) }) { r = r.copy(endMin = time(r.endMin, it)) })
            }
            gap(CheckBox(this@MainActivity).apply {
                text = "Chỉ cho xem trong khung giờ"
                textSize = 17f
                setTextColor(TEXT)
                minHeight = dp(52)
                isChecked = r.windowOn
                window.visibility = if (r.windowOn) View.VISIBLE else View.GONE
                setOnCheckedChangeListener { _, on -> r = r.copy(windowOn = on); window.visibility = if (on) View.VISIBLE else View.GONE }
            }, 14)
            gap(window, 6)
            gap(button("Lưu", primary = true) { onSave(r) }, 20)
            gap(button("Quay lại", onClick = onBack))
        }
    }

    // ---------------------------------------------------------------- Điện thoại phụ huynh

    private fun parentHome(): Unit = page("Giờ Xem", live = true, self = ::parentHome) {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            note("Chưa cho phép thông báo nên máy này sẽ không báo khi hết giờ.", DANGER, 14)
            gap(button("Bật thông báo", primary = true) {
                open(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName))
            })
        }
        batteryRow()
        if (store.remotes.isEmpty()) note("Chưa có thiết bị nào. Mở Giờ Xem trên tivi hoặc máy của con, vào Cài đặt để lấy mã ghép nối.", top = 14)
        else if (ParentService.instance?.online != true) note("Đang kết nối máy chủ thông báo.", DANGER, 14)
        store.remotes.toList().forEach { gap(remoteCard(it), 16) }
        gap(button("Thêm thiết bị", primary = store.remotes.isEmpty()) { addRemote() }, 20)
        if (store.remotes.isEmpty() && !parentOnly) gap(button("Chọn lại loại máy") {
            stopService(Intent(this@MainActivity, ParentService::class.java))
            store.role = Role.NONE
            home()
        })
    }

    private fun remoteCard(r: Remote) = card {
        val s = r.status
        addView(text(r.name, 20f, bold = true))
        if (s == null) {
            note("Chưa nhận được số liệu. Kiểm tra máy kia đã bật và có mạng.")
        } else {
            val today = com.gioxem.core.Policy.dayKey(s.at) == com.gioxem.core.Policy.dayKey(Clock.now())
            gap(text(when {
                !today -> "Hôm nay chưa có số liệu"
                s.reason == Reason.LOCK -> "Đang khóa"
                s.reason == Reason.QUOTA -> "Đã hết thời gian xem"
                s.reason == Reason.WINDOW -> "Ngoài giờ được xem"
                s.remainingSec < 0 -> "Hôm nay không giới hạn"
                else -> "Còn ${duration(s.remainingSec)}"
            }, 24f, ACCENT, true), 4)
            if (today) note("Đã xem ${duration(s.usedSec)} trên ${duration(s.limitSec)}, cập nhật lúc ${hhmm(s.at)}", top = 2)
            if (!s.canLock) note("Máy này chưa có quyền khóa màn hình hoặc quyền đã bị tắt.", DANGER)
        }
        gap(row(
            button("Thêm 15 phút") { command(r, Command.GRANT, 15) },
            button("Thêm 30 phút") { command(r, Command.GRANT, 30) }), 14)
        val special = s != null && s.override != Override.NONE
        gap(row(
            button("Khóa ngay") { command(r, Command.LOCK) },
            if (special) button("Về bình thường") { command(r, Command.NORMAL) }
            else button("Mở hết hôm nay") { command(r, Command.OPEN) }), 10)
        gap(row(
            button("Đổi quy định") {
                editRules(s?.rules ?: Rules(), ::parentHome) { command(r, Command.RULES, rules = it); parentHome() }
            },
            button("Xóa") {
                confirm("Bỏ theo dõi ${r.name}? Máy đó vẫn giới hạn giờ như đã đặt.", "Bỏ theo dõi") {
                    store.remotes.remove(r)
                    store.saveRemotes()
                    ParentService.instance?.resubscribe()
                    screen()
                }
            }), 10)
    }

    private fun command(r: Remote, type: String, minutes: Int = 0, rules: Rules? = null) {
        val sentAt = r.status?.at ?: 0
        ParentService.send(this, r, type, minutes, rules)
        toast("Đang gửi")
        // Máy kia luôn gửi lại trạng thái sau khi nhận lệnh, không thấy tức là đang tắt hoặc mất mạng.
        main.postDelayed({
            if ((r.status?.at ?: 0) == sentAt) toast("${r.name} chưa phản hồi. Lệnh sẽ được thực hiện khi máy đó bật và có mạng trong hôm nay.")
        }, 12_000)
    }

    /** Hỏi số liệu mới khi mở ứng dụng, tối đa 30 giây một lần để không vượt hạn mức của máy chủ. */
    private fun askAll() {
        val now = SystemClock.elapsedRealtime()
        if (lastAsk != 0L && now - lastAsk < 30_000) return
        lastAsk = now
        store.remotes.forEach { ParentService.send(this, it, Command.ASK) }
    }

    private fun addRemote(): Unit = page("Thêm thiết bị", back = ::parentHome, self = ::addRemote) {
        note("Nhập mã 12 ký tự hiện trong Cài đặt của Giờ Xem trên tivi hoặc máy của con.")
        val f = field("", "ABCD-EFGH-JKMN", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS)
        gap(f, 16)
        val err = note("", DANGER)
        gap(button("Ghép nối", primary = true) {
            val code = Link.parse(f.text.toString())
            when {
                code == null -> err.text = "Mã không đúng. Mã gồm 12 ký tự, không có số 0, số 1 và các chữ I, L, O, U."
                store.remotes.any { it.link.code == code } -> err.text = "Thiết bị này đã có trong danh sách."
                else -> {
                    val r = Remote(Link(code), "Thiết bị mới", null)
                    store.remotes.add(r)
                    store.saveRemotes()
                    ParentService.instance?.resubscribe() ?: App.startForRole(this@MainActivity)
                    // Chờ kênh nhận mở xong rồi mới hỏi, nếu không sẽ lỡ câu trả lời.
                    main.postDelayed({ ParentService.send(this@MainActivity, r, Command.ASK) }, 2000)
                    parentHome()
                }
            }
        })
        gap(button("Quay lại", onClick = ::parentHome))
        f.requestFocus()
    }

    @SuppressLint("BatteryLife")
    private fun LinearLayout.batteryRow() {
        if (getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(packageName)) return
        note("Máy đang giới hạn pin cho Giờ Xem, ứng dụng có thể bị tắt ngầm.", DANGER, 14)
        gap(button("Cho phép chạy nền") {
            leaveToSettings()
            open(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName")))
        })
    }

    private fun LinearLayout.callRow() {
        if (!Calls.permissionMissing(this@MainActivity)) return
        note("Khi máy để rung hoặc im lặng, màn hình khóa sẽ che cuộc gọi đến. Android sẽ hỏi quyền gọi và quản lý cuộc gọi, " +
            "Giờ Xem chỉ dùng để biết máy đang có cuộc gọi.", DANGER, 14)
        gap(button("Không che cuộc gọi đến") { requestPermissions(arrayOf(Manifest.permission.READ_PHONE_STATE), ASK_CALLS) })
    }

    private companion object {
        const val SCROLL = 0x47580001
        const val ASK_CALLS = 2
    }
}
