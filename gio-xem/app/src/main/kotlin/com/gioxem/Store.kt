package com.gioxem

import android.annotation.SuppressLint
import android.content.Context
import android.util.Log
import com.gioxem.core.GuardState
import com.gioxem.core.Link
import com.gioxem.core.Status
import com.gioxem.core.hex
import com.gioxem.core.unhex
import com.gioxem.net.Clock
import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec

enum class Role { NONE, CHILD, PARENT }

/** Thiết bị mà điện thoại phụ huynh đang theo dõi. */
class Remote(val link: Link, var name: String, var status: Status?)

/** Dữ liệu lưu trên máy. Chỉ dùng trên luồng chính. */
class Store private constructor(ctx: Context) {
    private val p = ctx.getSharedPreferences("gioxem", Context.MODE_PRIVATE)

    var role: Role
        get() = Role.valueOf(p.getString("role", null) ?: "NONE")
        set(v) = p.edit().putString("role", v.name).apply()

    // ---- Thiết bị bị giới hạn ----
    var deviceName: String
        get() = p.getString("name", null) ?: ""
        set(v) = p.edit().putString("name", v).apply()

    val link: Link by lazy {
        Link(p.getString("code", null) ?: Link.newCode().also { p.edit().putString("code", it).apply() })
    }

    var protection: Int
        get() = p.getInt("protection", 0)
        set(v) = p.edit().putInt("protection", v).apply()

    val guard: GuardState = p.getString("guard", null)?.let { orNull { GuardState.fromJson(JSONObject(it)) } } ?: GuardState()
    fun saveGuard() = p.edit().putString("guard", guard.toJson().toString()).apply()

    val hasPin get() = p.contains("pin")

    fun setPin(pin: String) {
        val salt = ByteArray(16).also { SecureRandom().nextBytes(it) }
        p.edit().putString("pin", salt.hex() + ":" + hash(pin, salt)).putInt("bad", 0).putLong("badUntil", 0).apply()
    }

    /** Trả về null nếu đúng, ngược lại là câu báo lỗi. Sai 5 lần thì phải chờ 5 phút. */
    fun checkPin(pin: String): String? {
        val now = Clock.now()
        val wait = p.getLong("badUntil", 0) - now
        if (wait in 1..LOCKOUT_MS) return "Nhập sai nhiều lần. Thử lại sau ${wait / 60_000 + 1} phút"
        val (salt, h) = p.getString("pin", null)!!.split(":")
        if (MessageDigest.isEqual(hash(pin, salt.unhex()).toByteArray(), h.toByteArray())) {
            p.edit().putInt("bad", 0).apply()
            return null
        }
        val bad = p.getInt("bad", 0) + 1
        if (bad >= 5) {
            p.edit().putInt("bad", 0).putLong("badUntil", now + LOCKOUT_MS).apply()
            return "Nhập sai 5 lần. Thử lại sau 5 phút"
        }
        p.edit().putInt("bad", bad).apply()
        return "Mã PIN không đúng"
    }

    private fun hash(pin: String, salt: ByteArray) =
        SecretKeyFactory.getInstance("PBKDF2WithHmacSHA1")
            .generateSecret(PBEKeySpec(pin.toCharArray(), salt, 10_000, 256)).encoded.hex()

    // ---- Điện thoại phụ huynh ----
    val remotes: MutableList<Remote> = JSONArray(p.getString("remotes", null) ?: "[]").let { a ->
        MutableList(a.length()) { i ->
            a.getJSONObject(i).let { Remote(Link(it.getString("code")), it.getString("name"), it.optJSONObject("st")?.let { s -> orNull { Status.fromJson(s) } }) }
        }
    }

    fun saveRemotes() {
        val a = JSONArray()
        remotes.forEach { a.put(JSONObject().put("code", it.link.code).put("name", it.name).put("st", it.status?.toJson())) }
        p.edit().putString("remotes", a.toString()).apply()
    }

    /** Dữ liệu lưu từ phiên bản khác hoặc bị hỏng thì bỏ qua, không để ứng dụng sập và ngừng giới hạn giờ. */
    private fun <T> orNull(f: () -> T): T? = try { f() } catch (e: Exception) { Log.w("GioXem", "store: $e"); null }

    companion object {
        private const val LOCKOUT_MS = 300_000L

        @SuppressLint("StaticFieldLeak")
        private var inst: Store? = null
        fun get(c: Context) = inst ?: Store(c.applicationContext).also { inst = it }
    }
}
