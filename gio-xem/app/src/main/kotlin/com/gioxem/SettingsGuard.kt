package com.gioxem

import android.accessibilityservice.AccessibilityService
import android.app.admin.DeviceAdminReceiver
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.SystemClock
import android.provider.Settings
import android.view.accessibility.AccessibilityEvent
import com.gioxem.ui.SettingsLock

/**
 * Hai việc, đều không đọc nội dung màn hình:
 * 1. Hiện màn hình khóa trên những tivi không có mục cấp quyền "Hiện trên các ứng dụng khác".
 * 2. Biết tên ứng dụng vừa mở, để hỏi PIN khi đó là Cài đặt máy hoặc hộp thoại gỡ ứng dụng.
 */
class LockAccessibilityService : AccessibilityService() {
    private val protectedApps by lazy { SettingsGuard.protectedPackages(this) }
    private val launcher by lazy {
        Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).resolveActivity(packageManager)?.packageName
    }
    lateinit var settingsLock: SettingsLock
        private set

    override fun onServiceConnected() {
        settingsLock = SettingsLock(this)
        // Nạp sẵn để lần đầu mở Cài đặt cũng bị che ngay.
        protectedApps.size
        launcher
        instance = this
        App.startForRole(this)
    }

    override fun onAccessibilityEvent(e: AccessibilityEvent?) {
        if (e?.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
        val pkg = e.packageName?.toString() ?: return
        // Chỉ tin màn hình chính, không tin ứng dụng khác: một thông báo nhỏ hiện lên cũng tạo sự kiện này.
        if (pkg == launcher) settingsLock.homePressed()
        if (pkg !in protectedApps || SettingsGuard.passActive()) return
        val screen = e.className?.toString() ?: ""
        if (SettingsGuard.harmless.any { it in screen }) return
        // Dịch vụ đếm giờ chỉ chạy khi đây là máy của con và đã đặt PIN.
        if (GuardService.instance?.mayAskPin() == true) settingsLock.show()
    }

    override fun onInterrupt() = Unit

    override fun onUnbind(i: Intent?): Boolean {
        settingsLock.hide()
        instance = null
        return super.onUnbind(i)
    }

    companion object {
        var instance: LockAccessibilityService? = null
            private set
    }
}

object SettingsGuard {
    private const val PASS_MS = 300_000L
    private var passUntil = 0L

    /**
     * Màn hình thuộc các ứng dụng được bảo vệ nhưng cần cho sử dụng bình thường: khởi động máy, xác nhận mật khẩu máy,
     * hộp thoại xin quyền của ứng dụng khác (Android 9 trở xuống), hộp thoại mở ứng dụng khác của Xiaomi.
     */
    val harmless = listOf("FallbackHome", "ConfirmLock", "ConfirmDeviceCredential", "GrantPermissions", "wakepath")

    /** Ba mẹ vừa nhập đúng PIN: cho dùng Cài đặt trong 5 phút, hoặc đến khi tắt màn hình. */
    fun pass() { passUntil = SystemClock.elapsedRealtime() + PASS_MS }
    fun endPass() { passUntil = 0 }
    fun passActive() = SystemClock.elapsedRealtime() < passUntil

    /** Hỏi hệ thống ứng dụng nào đang giữ các mục cài đặt, cộng thêm trang quản lý riêng của từng hãng. */
    fun protectedPackages(c: Context): Set<String> {
        val self = Uri.parse("package:${c.packageName}")
        @Suppress("DEPRECATION")
        val found = listOf(
            Intent(Settings.ACTION_SETTINGS),
            Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS),
            Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION),
            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, self),
            Intent(Intent.ACTION_DELETE, self),
            Intent(Intent.ACTION_UNINSTALL_PACKAGE, self),
        ).mapNotNull { it.resolveActivity(c.packageManager)?.packageName }
        return (found + OEM).toSet() - setOf("android", c.packageName)
    }

    private val OEM = listOf(
        "com.android.settings", "com.android.tv.settings",
        "com.android.packageinstaller", "com.google.android.packageinstaller",
        "com.miui.securitycenter",
        "com.samsung.android.lool", "com.samsung.accessibility",
        "com.coloros.safecenter", "com.oplus.safecenter", "com.oplus.battery",
        "com.iqoo.secure", "com.vivo.permissionmanager",
        "com.huawei.systemmanager",
    )

    fun admin(c: Context) = ComponentName(c, UninstallBlocker::class.java)
    fun blockUninstallIntent(c: Context): Intent = Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN)
        .putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, admin(c))
        .putExtra(DevicePolicyManager.EXTRA_ADD_EXPLANATION, "Bật để ứng dụng Giờ Xem không bị gỡ khi chưa có ba mẹ cho phép.")

    /** Nhiều tivi không có màn hình bật tính năng này. */
    fun canBlockUninstall(c: Context) = c.packageManager.hasSystemFeature("android.software.device_admin") &&
        blockUninstallIntent(c).resolveActivity(c.packageManager) != null

    fun uninstallBlocked(c: Context) = c.getSystemService(DevicePolicyManager::class.java)?.isAdminActive(admin(c)) == true
}

/** Khi đang bật, Android không cho gỡ ứng dụng. Không xin thêm quyền quản trị nào khác. */
class UninstallBlocker : DeviceAdminReceiver() {
    override fun onDisableRequested(c: Context, i: Intent): CharSequence =
        "Tắt mục này thì Giờ Xem có thể bị gỡ khỏi máy. Ba mẹ sẽ nhận được thông báo."
}
