package com.gioxem.core

/** Mỗi thứ đang diễn ra chỉ được tính trong [maxMs] kể từ lần đầu thấy nó. Phải được hỏi đều đặn. */
class Grace<K>(private val maxMs: Long) {
    private var since = emptyMap<K, Long>()

    fun fresh(now: Long, current: Collection<K>): Boolean {
        since = current.associateWith { since[it] ?: now }
        return since.values.any { now - it < maxMs }
    }
}
