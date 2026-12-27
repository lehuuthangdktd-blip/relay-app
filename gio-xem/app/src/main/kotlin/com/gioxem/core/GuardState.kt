package com.gioxem.core

import org.json.JSONArray
import org.json.JSONObject

/** Toàn bộ trạng thái của thiết bị bị giới hạn. Không phụ thuộc Android để kiểm thử được. */
class GuardState {
    var rules = Rules()
    var rulesAt = 0L
    private val days = sortedMapOf<String, Day>()
    private val seen = ArrayDeque<String>()
    private var blockedKey = ""
    private var lastActiveAt = 0L
    private var lastRemaining = -1

    fun day(now: Long): Day = days.getOrPut(Policy.dayKey(now)) {
        // Lưu theo từng ngày: chỉnh đồng hồ tới lui không xóa được số phút đã xem.
        while (days.size > 30) days.remove(days.firstKey())
        Day()
    }

    fun verdict(now: Long) = Policy.evaluate(rules, day(now), now)

    /**
     * Gọi đều đặn. active: màn hình đang bật và có người dùng. Trả về tên sự kiện cần báo, hoặc null.
     * Chỉ tính giờ khi đang xem, không tính khi màn hình đã khóa.
     */
    fun tick(now: Long, deltaMs: Long, active: Boolean): String? {
        if (!active) return null
        val before = verdict(now)
        if (!before.blocked) day(now).usedMs += deltaMs
        val v = verdict(now)
        val continuous = now - lastActiveAt in 0..60_000
        lastActiveAt = now
        var event: String? = null
        if (v.blocked) {
            val key = Policy.dayKey(now) + v.reason
            val alreadyTold = key == blockedKey || (continuous && blockedKey.isNotEmpty())
            if (!alreadyTold) event = when (v.reason) {
                Reason.QUOTA -> Status.EXPIRED
                Reason.WINDOW -> Status.WINDOW
                else -> null
            }
            blockedKey = key
        } else {
            blockedKey = ""
            if (v.remainingSec in 1..WARN_SEC && lastRemaining > WARN_SEC) event = Status.WARN
        }
        lastRemaining = v.remainingSec
        return event
    }

    /** Thực hiện lệnh. Trả về false nếu lệnh trùng, quá cũ hoặc không hiểu. */
    fun apply(c: Command, now: Long): Boolean {
        if (c.id in seen) return false
        seen.addLast(c.id)
        while (seen.size > 100) seen.removeFirst()
        if (c.type == Command.RULES) {
            if (c.rules == null || c.at <= rulesAt) return false
            rules = c.rules
            rulesAt = c.at
            return true
        }
        if (c.type == Command.ASK) return now - c.at < 120_000
        // Lệnh trong ngày chỉ có giá trị đúng ngày gửi, tivi bật lại hôm sau sẽ bỏ qua.
        if (Policy.dayKey(c.at) != Policy.dayKey(now)) return false
        val d = day(now)
        when (c.type) {
            Command.GRANT -> Policy.grant(rules, d, c.minutes, now)
            Command.LOCK -> d.override = Override.LOCK
            Command.OPEN -> d.override = Override.OPEN
            Command.NORMAL -> d.override = Override.NONE
            else -> return false
        }
        return true
    }

    fun status(event: String, name: String, now: Long, canLock: Boolean): Status {
        val v = verdict(now)
        val d = day(now)
        return Status(event, name, now, d.usedSec, v.limitSec, v.remainingSec, v.reason, d.override, rules, canLock)
    }

    fun toJson(): JSONObject = JSONObject()
        .put("rules", rules.toJson()).put("rulesAt", rulesAt).put("bk", blockedKey)
        .put("seen", JSONArray(seen.toList()))
        .put("days", JSONObject().also { o ->
            days.forEach { (k, d) ->
                o.put(k, JSONObject().put("u", d.usedMs).put("b", d.bonusSec).put("p", d.passUntil).put("o", d.override.name))
            }
        })

    companion object {
        const val WARN_SEC = 300

        fun fromJson(j: JSONObject) = GuardState().apply {
            rules = Rules.fromJson(j.getJSONObject("rules"))
            rulesAt = j.getLong("rulesAt")
            blockedKey = j.getString("bk")
            j.getJSONArray("seen").let { a -> for (i in 0 until a.length()) seen.addLast(a.getString(i)) }
            val o = j.getJSONObject("days")
            for (k in o.keys()) o.getJSONObject(k).let {
                days[k] = Day(it.getLong("u"), it.getInt("b"), it.getLong("p"), Override.valueOf(it.getString("o")))
            }
        }
    }
}
