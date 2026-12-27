package com.gioxem

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.AudioPlaybackConfiguration
import android.os.Build
import android.os.SystemClock
import android.telecom.TelecomManager
import android.telephony.TelephonyManager
import com.gioxem.core.Grace

/** Nhận biết cuộc gọi trên điện thoại của con, để màn hình khóa không che mất. */
class Calls(private val c: Context) {
    private val audio = c.getSystemService(AudioManager::class.java)
    private val phone: TelephonyManager? = c.getSystemService(TelephonyManager::class.java)
    private val telecom: TelecomManager? = c.getSystemService(TelecomManager::class.java)
    private val rings = Grace<AudioPlaybackConfiguration>(RING_MS)

    /**
     * Có người đang gọi đến. Không thể chỉ dựa vào chế độ âm thanh: máy để rung hoặc im lặng thì Android
     * không chuyển sang MODE_RINGTONE.
     */
    fun ringing() = audio.mode == AudioManager.MODE_RINGTONE ||
        phoneState() == TelephonyManager.CALL_STATE_RINGING || ringtonePlaying()

    /** Đang gọi bằng sim, hoặc bằng ứng dụng có khai báo cuộc gọi với Android. */
    fun onPhone() = audio.mode == AudioManager.MODE_IN_CALL || phoneState() != TelephonyManager.CALL_STATE_IDLE || appCall()

    /** Có ứng dụng đang dùng đường đàm thoại: Zalo, Messenger, nhưng cũng có thể là game có nói chuyện. */
    fun talking() = audio.mode == AudioManager.MODE_IN_COMMUNICATION

    @SuppressLint("MissingPermission")
    @Suppress("DEPRECATION")
    private fun phoneState() =
        if (Build.VERSION.SDK_INT < 31 || granted(c)) phone?.callState ?: TelephonyManager.CALL_STATE_IDLE
        else TelephonyManager.CALL_STATE_IDLE

    @SuppressLint("MissingPermission")
    private fun appCall() = granted(c) && telecom?.isInCall == true

    /**
     * Ứng dụng gọi điện không khai báo với Android nhưng đang phát nhạc chuông. Không cuộc gọi nào đổ chuông
     * quá 90 giây, lâu hơn là ứng dụng quên tắt trình phát.
     */
    private fun ringtonePlaying() = Build.VERSION.SDK_INT >= 26 && rings.fresh(
        SystemClock.elapsedRealtime(),
        audio.activePlaybackConfigurations.filter { it.audioAttributes.usage == AudioAttributes.USAGE_NOTIFICATION_RINGTONE },
    )

    companion object {
        private const val RING_MS = 90_000L

        private fun granted(c: Context) =
            c.checkSelfPermission(Manifest.permission.READ_PHONE_STATE) == PackageManager.PERMISSION_GRANTED

        /** Android 12 trở lên chỉ cho biết trạng thái cuộc gọi khi có quyền này. */
        fun permissionMissing(c: Context) = Build.VERSION.SDK_INT >= 31 && !granted(c) &&
            c.packageManager.hasSystemFeature(PackageManager.FEATURE_TELEPHONY)
    }
}
