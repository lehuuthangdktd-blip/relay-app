package com.gioxem.core

/** Các lớp bảo vệ đang bật trên máy của con, dạng cờ bit. */
object Protection {
    const val LOCK = 1      // khóa được màn hình khi hết giờ
    const val SETTINGS = 2  // hỏi PIN khi mở Cài đặt máy
    const val UNINSTALL = 4 // chống gỡ ứng dụng
}

/**
 * Phát hiện lớp bảo vệ bị tắt để báo ba mẹ. Gọi mỗi giây.
 * saved: những lớp đã bật lần gần nhất, được lưu qua khởi động lại máy.
 */
class ProtectionWatch(saved: Int) {
    var saved = saved
        private set
    private var seen = 0
    private var missing = 0

    /** Trả về true nếu có lớp vừa bị tắt mà không phải do ba mẹ (byParent: vừa nhập đúng PIN). */
    fun check(now: Int, byParent: Boolean): Boolean {
        seen = seen or now
        val lost = saved and now.inv()
        if (lost == 0 || byParent) {
            saved = now
            missing = 0
            return false
        }
        // Lúc máy mới bật, dịch vụ trợ năng cần thời gian để chạy nên chờ lâu hơn trước khi kết luận.
        if (++missing < if (lost and seen != 0) 3 else 90) return false
        saved = now
        missing = 0
        return true
    }
}
