package com.gioxem.core

import org.json.JSONObject
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * Kênh liên lạc suy ra từ mã ghép nối. Máy chủ thông báo chỉ thấy tên kênh ngẫu nhiên và nội dung đã mã hóa
 * AES-GCM, không đọc và không giả mạo được lệnh.
 */
class Link(val code: String) {
    private val root = MessageDigest.getInstance("SHA-256").digest("gioxem:$code".toByteArray())
    private val key = SecretKeySpec(derive("key"), "AES")

    /** Thiết bị bị giới hạn gửi lên, điện thoại phụ huynh nhận. */
    val up = "gx" + derive("up").hex().take(30)

    /** Điện thoại phụ huynh gửi lệnh xuống. */
    val down = "gx" + derive("down").hex().take(30)

    private fun derive(label: String): ByteArray =
        Mac.getInstance("HmacSHA256").run { init(SecretKeySpec(root, algorithm)); doFinal(label.toByteArray()) }

    fun seal(topic: String, j: JSONObject): String {
        val iv = ByteArray(12).also { rnd.nextBytes(it) }
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(128, iv))
        c.updateAAD(topic.toByteArray())
        return (iv + c.doFinal(j.toString().toByteArray())).hex()
    }

    /** Trả về null nếu nội dung không giải mã được hoặc sai khóa. */
    fun open(topic: String, body: String): JSONObject? = try {
        val b = body.trim().unhex()
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, b, 0, 12))
        c.updateAAD(topic.toByteArray())
        JSONObject(String(c.doFinal(b, 12, b.size - 12)))
    } catch (e: Exception) {
        null
    }

    companion object {
        private val rnd = SecureRandom()

        // Bỏ 0, 1, I, L, O, U để không đọc nhầm trên màn hình tivi. 12 ký tự = 58 bit.
        private const val ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ"
        const val CODE_LEN = 12

        fun newCode() = String(CharArray(CODE_LEN) { ALPHABET[rnd.nextInt(ALPHABET.length)] })
        fun pretty(code: String) = code.chunked(4).joinToString("-")

        /** Chuẩn hóa mã người dùng gõ. Trả về null nếu sai độ dài hoặc có ký tự lạ. */
        fun parse(s: String): String? = s.uppercase().filter { it.isLetterOrDigit() }
            .takeIf { it.length == CODE_LEN && it.all { c -> c in ALPHABET } }

        fun randomId() = ByteArray(8).also { rnd.nextBytes(it) }.hex()
    }
}

fun ByteArray.hex() = joinToString("") { "%02x".format(it) }
fun String.unhex(): ByteArray {
    require(length % 2 == 0)
    return ByteArray(length / 2) { substring(it * 2, it * 2 + 2).toInt(16).toByte() }
}

/** Lệnh từ điện thoại phụ huynh. */
data class Command(
    val type: String,
    val at: Long,
    val minutes: Int = 0,
    val rules: Rules? = null,
    val id: String = Link.randomId(),
) {
    fun toJson(): JSONObject = JSONObject().put("c", type).put("at", at).put("id", id).put("min", minutes)
        .apply { if (rules != null) put("rules", rules.toJson()) }

    companion object {
        const val ASK = "ask"
        const val GRANT = "grant"
        const val LOCK = "lock"
        const val OPEN = "open"
        const val NORMAL = "normal"
        const val RULES = "rules"

        fun fromJson(j: JSONObject) = Command(
            j.getString("c"), j.getLong("at"), j.optInt("min").coerceIn(0, 600),
            j.optJSONObject("rules")?.let { Rules.fromJson(it) }, j.getString("id"),
        )
    }
}

/** Trạng thái thiết bị gửi về. event rỗng là cập nhật thường, khác rỗng thì điện thoại phải báo. */
data class Status(
    val event: String,
    val name: String,
    val at: Long,
    val usedSec: Int,
    val limitSec: Int,
    val remainingSec: Int,
    val reason: Reason,
    val override: Override,
    val rules: Rules,
    /** false: máy đã hết giờ nhưng không khóa được vì quyền chưa cấp hoặc bị tắt. */
    val canLock: Boolean,
) {
    fun toJson(): JSONObject = JSONObject().put("ev", event).put("n", name).put("at", at)
        .put("u", usedSec).put("l", limitSec).put("r", remainingSec)
        .put("why", reason.name).put("o", override.name).put("rules", rules.toJson()).put("lk", canLock)

    companion object {
        const val WARN = "warn"
        const val EXPIRED = "expired"
        const val WINDOW = "window"
        const val UNPROTECTED = "off"

        fun fromJson(j: JSONObject) = Status(
            j.getString("ev"), j.getString("n"), j.getLong("at"), j.getInt("u"), j.getInt("l"), j.getInt("r"),
            Reason.valueOf(j.getString("why")), Override.valueOf(j.getString("o")), Rules.fromJson(j.getJSONObject("rules")), j.optBoolean("lk", true),
        )
    }
}
