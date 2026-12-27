package com.gioxem.core

import org.json.JSONObject
import java.util.Calendar

/** Quy định thời gian xem của một thiết bị. */
data class Rules(
    val weekdayMin: Int = 60,
    val weekendMin: Int = 120,
    val windowOn: Boolean = false,
    val startMin: Int = 7 * 60,
    val endMin: Int = 21 * 60 + 30,
) {
    fun toJson(): JSONObject = JSONObject()
        .put("wd", weekdayMin).put("we", weekendMin)
        .put("w", windowOn).put("s", startMin).put("e", endMin)

    companion object {
        fun fromJson(j: JSONObject) = Rules(
            j.getInt("wd").coerceIn(0, 1440), j.getInt("we").coerceIn(0, 1440),
            j.getBoolean("w"), j.getInt("s").coerceIn(0, 1439), j.getInt("e").coerceIn(0, 1439),
        )
    }
}

enum class Override { NONE, OPEN, LOCK }
enum class Reason { NONE, QUOTA, WINDOW, LOCK }

/** Số liệu trong một ngày. passUntil: mốc (ms) được xem ngoài khung giờ khi phụ huynh cho thêm. */
data class Day(
    var usedMs: Long = 0,
    var bonusSec: Int = 0,
    var passUntil: Long = 0,
    var override: Override = Override.NONE,
) {
    val usedSec get() = (usedMs / 1000).toInt()
}

/** remainingSec = -1 nghĩa là không giới hạn đến hết ngày. */
data class Verdict(val blocked: Boolean, val reason: Reason, val remainingSec: Int, val limitSec: Int)

object Policy {
    fun dayKey(now: Long): String = Calendar.getInstance().run {
        timeInMillis = now
        "%04d%02d%02d".format(java.util.Locale.ROOT,
            get(Calendar.YEAR), get(Calendar.MONTH) + 1, get(Calendar.DAY_OF_MONTH))
    }

    private fun secOfDay(now: Long): Int = Calendar.getInstance().run {
        timeInMillis = now
        get(Calendar.HOUR_OF_DAY) * 3600 + get(Calendar.MINUTE) * 60 + get(Calendar.SECOND)
    }

    fun baseLimitSec(r: Rules, now: Long): Int {
        val d = Calendar.getInstance().apply { timeInMillis = now }.get(Calendar.DAY_OF_WEEK)
        return 60 * if (d == Calendar.SATURDAY || d == Calendar.SUNDAY) r.weekendMin else r.weekdayMin
    }

    /** Số giây còn lại của khung giờ, 0 nếu đang ngoài khung giờ. Hỗ trợ khung giờ qua nửa đêm. */
    fun windowLeftSec(r: Rules, now: Long): Int {
        if (!r.windowOn || r.startMin == r.endMin) return Int.MAX_VALUE
        val s = secOfDay(now)
        val start = r.startMin * 60
        val end = r.endMin * 60
        return when {
            start < end -> if (s in start until end) end - s else 0
            s >= start -> 86400 - s + end
            s < end -> end - s
            else -> 0
        }
    }

    fun evaluate(r: Rules, d: Day, now: Long): Verdict {
        val limit = baseLimitSec(r, now) + d.bonusSec
        if (d.override == Override.LOCK) return Verdict(true, Reason.LOCK, 0, limit)
        if (d.override == Override.OPEN) return Verdict(false, Reason.NONE, -1, limit)
        val quota = limit - d.usedSec
        if (quota <= 0) return Verdict(true, Reason.QUOTA, 0, limit)
        val pass = ((d.passUntil - now) / 1000).coerceIn(0, 86400).toInt()
        val window = maxOf(windowLeftSec(r, now), pass)
        if (window <= 0) return Verdict(true, Reason.WINDOW, 0, limit)
        return Verdict(false, Reason.NONE, minOf(quota, window), limit)
    }

    /** Cho thêm phút kể từ lúc này, kể cả khi đã xem quá hạn mức hoặc đang ngoài khung giờ. */
    fun grant(r: Rules, d: Day, minutes: Int, now: Long) {
        if (d.override == Override.LOCK) d.override = Override.NONE
        d.bonusSec = maxOf(d.bonusSec, d.usedSec - baseLimitSec(r, now)) + minutes * 60
        d.passUntil = maxOf(d.passUntil, now + minutes * 60_000L)
    }
}
