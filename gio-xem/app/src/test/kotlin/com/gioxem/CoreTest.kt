package com.gioxem

import com.gioxem.core.*
import org.junit.Assert.*
import org.junit.Test
import java.util.Calendar

class CoreTest {
    // 28/12/2026 là thứ Hai, 27/12/2026 là Chủ nhật.
    private fun at(day: Int, h: Int, m: Int = 0) = Calendar.getInstance().run {
        clear(); set(2026, Calendar.DECEMBER, day, h, m, 0); timeInMillis
    }

    private fun GuardState.watch(from: Long, minutes: Int): Pair<Long, List<String>> {
        val ev = mutableListOf<String>()
        var t = from
        repeat(minutes * 60) { tick(t, 1000, true)?.let(ev::add); t += 1000 }
        return t to ev
    }

    @Test fun `het han muc thi canh bao roi khoa va bao dung mot lan`() {
        val s = GuardState()
        val (t, ev) = s.watch(at(28, 18), 90)
        assertEquals(listOf(Status.WARN, Status.EXPIRED), ev)
        assertEquals(Reason.QUOTA, s.verdict(t).reason)
        assertEquals("khong tinh gio khi da khoa", 3600, s.day(t).usedSec)
    }

    @Test fun `cuoi tuan dung han muc rieng`() {
        val s = GuardState()
        val (t, _) = s.watch(at(27, 8), 100)
        assertFalse(s.verdict(t).blocked)
        assertEquals(20 * 60, s.verdict(t).remainingSec)
    }

    @Test fun `tat man hinh khong tinh gio`() {
        val s = GuardState()
        s.tick(at(28, 9), 60_000, false)
        assertEquals(0, s.day(at(28, 9)).usedSec)
    }

    @Test fun `cho them gio mo khoa roi bao lai khi het`() {
        val s = GuardState()
        val (t, _) = s.watch(at(28, 18), 61)
        assertTrue(s.apply(Command(Command.GRANT, t, 15), t))
        assertEquals(900, s.verdict(t).remainingSec)
        val (_, ev) = s.watch(t, 16)
        assertEquals(listOf(Status.WARN, Status.EXPIRED), ev)
    }

    @Test fun `them gio van du khi han muc bi giam duoi so da xem`() {
        val s = GuardState()
        val (t, _) = s.watch(at(28, 18), 50)
        s.apply(Command(Command.RULES, t, rules = Rules(weekdayMin = 10)), t)
        assertTrue(s.verdict(t).blocked)
        s.apply(Command(Command.GRANT, t, 15), t)
        assertEquals(900, s.verdict(t).remainingSec)
    }

    @Test fun `ngoai khung gio thi khoa, cho them thi xem duoc dung so phut`() {
        val s = GuardState().apply { rules = Rules(windowOn = true, startMin = 420, endMin = 1290) }
        assertEquals(Reason.WINDOW, s.verdict(at(28, 22)).reason)
        assertEquals(Reason.WINDOW, s.verdict(at(28, 6, 59)).reason)
        assertFalse(s.verdict(at(28, 7)).blocked)
        assertEquals("con lai theo khung gio", 600, s.verdict(at(28, 21, 20)).remainingSec)
        s.apply(Command(Command.GRANT, at(28, 22), 15), at(28, 22))
        assertFalse(s.verdict(at(28, 22, 14)).blocked)
        assertTrue(s.verdict(at(28, 22, 15)).blocked)
    }

    @Test fun `khung gio qua nua dem`() {
        val r = Rules(windowOn = true, startMin = 20 * 60, endMin = 60)
        assertEquals(2 * 3600, Policy.windowLeftSec(r, at(28, 23)))
        assertEquals(1800, Policy.windowLeftSec(r, at(28, 0, 30)))
        assertEquals(0, Policy.windowLeftSec(r, at(28, 12)))
    }

    @Test fun `khoa ngay, mo het hom nay, ve binh thuong`() {
        val s = GuardState()
        val t = at(28, 9)
        s.apply(Command(Command.LOCK, t), t)
        assertEquals(Reason.LOCK, s.verdict(t).reason)
        assertNull("phu huynh tu khoa thi khong can bao", s.tick(t, 1000, true))
        s.apply(Command(Command.OPEN, t), t)
        assertEquals(-1, s.verdict(t).remainingSec)
        s.apply(Command(Command.NORMAL, t), t)
        assertEquals(3600, s.verdict(t).remainingSec)
        assertFalse("sang ngay moi het hieu luc", s.verdict(at(29, 9)).blocked)
    }

    @Test fun `lenh trung va lenh hom qua bi bo qua`() {
        val s = GuardState()
        val t = at(28, 9)
        val c = Command(Command.GRANT, t, 30)
        assertTrue(s.apply(c, t))
        assertFalse(s.apply(c, t))
        assertFalse(s.apply(Command(Command.GRANT, at(27, 20), 30), t))
        assertEquals(90 * 60, s.verdict(t).limitSec)
    }

    @Test fun `quy dinh cu khong de len quy dinh moi`() {
        val s = GuardState()
        val t = at(28, 9)
        assertTrue(s.apply(Command(Command.RULES, t, rules = Rules(weekdayMin = 30)), t))
        assertFalse(s.apply(Command(Command.RULES, t - 1000, rules = Rules(weekdayMin = 500)), t))
        assertEquals(30, s.rules.weekdayMin)
    }

    @Test fun `chinh dong ho toi lui khong xoa gio da xem`() {
        val s = GuardState()
        s.watch(at(28, 18), 61)
        s.watch(at(29, 18), 1)
        assertTrue(s.verdict(at(28, 19, 5)).blocked)
    }

    @Test fun `luu va doc lai khong mat trang thai, khong bao lai`() {
        val s = GuardState()
        val (t, _) = s.watch(at(28, 18), 61)
        val r = GuardState.fromJson(org.json.JSONObject(s.toJson().toString()))
        assertTrue(r.verdict(t).blocked)
        assertNull(r.tick(t + 3_600_000, 1000, true))
    }

    @Test fun `ma hoa dung khoa thi doc duoc, sai khoa hoac sai kenh thi khong`() {
        val a = Link(Link.newCode())
        val st = GuardState().status(Status.EXPIRED, "Tivi phòng khách", at(28, 19), true)
        val body = a.seal(a.up, st.toJson())
        assertEquals(st, Status.fromJson(Link(a.code).open(a.up, body)!!))
        assertNull(a.open(a.down, body))
        assertNull(Link(Link.newCode()).open(a.up, body))
        assertNull(a.open(a.up, "xyz"))
        assertTrue("vuot gioi han 4096 byte cua ntfy", body.length < 4096)
        assertNotEquals(a.up, a.down)
    }

    @Test fun `doc duoc trang thai tu phien ban cu chua co truong canLock`() {
        val j = GuardState().status("", "Tivi", at(28, 19), true).toJson().apply { remove("lk") }
        assertTrue(Status.fromJson(j).canLock)
    }

    private val all = Protection.LOCK or Protection.SETTINGS or Protection.UNINSTALL
    private fun ProtectionWatch.run(now: Int, seconds: Int, byParent: Boolean = false) = (1..seconds).count { check(now, byParent) }

    @Test fun `tat bao ve thi bao dung mot lan`() {
        val w = ProtectionWatch(0)
        assertEquals(0, w.run(all, 10))
        assertEquals(1, w.run(Protection.LOCK, 60))
        assertEquals(Protection.LOCK, w.saved)
    }

    @Test fun `ba me tu tat thi khong bao`() {
        val w = ProtectionWatch(all)
        w.run(all, 5)
        assertEquals(0, w.run(0, 10, byParent = true))
        assertEquals(0, w.run(0, 100))
    }

    @Test fun `may moi bat cho tro nang chay, qua 90 giay khong thay moi bao`() {
        assertEquals(0, ProtectionWatch(all).run { run(Protection.LOCK, 80) + run(all, 10) })
        assertEquals(1, ProtectionWatch(all).run(Protection.LOCK, 200))
    }

    @Test fun `chuong keo dai qua lau thi bo qua, chuong moi van tinh`() {
        val g = Grace<String>(90)
        assertTrue(g.fresh(0, listOf("quen tat")))
        assertTrue(g.fresh(89, listOf("quen tat")))
        assertFalse(g.fresh(90, listOf("quen tat")))
        assertTrue(g.fresh(91, listOf("quen tat", "zalo")))
        assertFalse(g.fresh(100, emptyList()))
        assertTrue(g.fresh(101, listOf("quen tat")))
    }

    @Test fun `ma ghep noi`() {
        val c = Link.newCode()
        assertEquals(c, Link.parse(Link.pretty(c).lowercase()))
        assertNull(Link.parse("ABC"))
        assertNull(Link.parse("ABCDEFGH1234"))
    }
}
