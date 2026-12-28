package com.gioxem.ui

import android.annotation.SuppressLint
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.StateListDrawable
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.Button
import android.widget.GridLayout
import android.widget.LinearLayout
import android.widget.TextView
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

const val BG = 0xFF0F1B2D.toInt()
const val CARD = 0xFF1B2D49.toInt()
const val CONTROL = 0xFF2A4166.toInt()
const val TEXT = 0xFFF3F6FA.toInt()
const val MUTED = 0xFFA9B8CC.toInt()
const val ACCENT = 0xFFFFC24B.toInt()
const val DANGER = 0xFFFF8A7A.toInt()
const val OK = 0xFF7FDBA0.toInt()

/** 425 -> 07:05 */
fun clock(minOfDay: Int) = "%02d:%02d".format(Locale.ROOT, minOfDay / 60, minOfDay % 60)

fun hhmm(ms: Long): String = SimpleDateFormat("HH:mm", Locale.ROOT).format(Date(ms))
fun dateTime(ms: Long): String = SimpleDateFormat("HH:mm 'ngày' dd/MM/yyyy", Locale.ROOT).format(Date(ms))

/** 3900 -> 1 giờ 5 phút */
fun duration(sec: Int): String {
    if (sec in 1..59) return "dưới 1 phút"
    val m = (sec + 30) / 60
    return when {
        m < 60 -> "$m phút"
        m % 60 == 0 -> "${m / 60} giờ"
        else -> "${m / 60} giờ ${m % 60} phút"
    }
}

fun Context.dp(v: Int) = (v * resources.displayMetrics.density + 0.5f).toInt()

fun lp(w: Int, h: Int, top: Int = 0, weight: Float = 0f) = LinearLayout.LayoutParams(w, h, weight).apply { topMargin = top }

fun Context.shape(color: Int, radius: Int = 14, stroke: Int = 0) = GradientDrawable().apply {
    setColor(color)
    cornerRadius = dp(radius).toFloat()
    if (stroke != 0) setStroke(dp(3), stroke)
}

/** Nền nút có viền rõ khi được chọn bằng điều khiển tivi. */
fun Context.buttonBg(color: Int): Drawable = StateListDrawable().apply {
    addState(intArrayOf(android.R.attr.state_pressed), shape(ACCENT))
    addState(intArrayOf(android.R.attr.state_focused), shape(if (color == ACCENT) 0xFFFFDC94.toInt() else CONTROL, stroke = Color.WHITE))
    addState(intArrayOf(), shape(color))
}

fun Context.text(s: String, size: Float = 16f, color: Int = TEXT, bold: Boolean = false) = TextView(this).apply {
    text = s
    textSize = size
    setTextColor(color)
    if (bold) typeface = Typeface.DEFAULT_BOLD
}

fun Context.button(s: String, primary: Boolean = false, onClick: () -> Unit) = Button(this).apply {
    text = s
    isAllCaps = false
    textSize = 16f
    stateListAnimator = null
    background = buttonBg(if (primary) ACCENT else CONTROL)
    setTextColor(ColorStateList(
        arrayOf(intArrayOf(android.R.attr.state_pressed), intArrayOf()),
        intArrayOf(BG, if (primary) BG else TEXT)))
    minHeight = dp(50)
    minimumHeight = dp(50)
    minWidth = 0
    minimumWidth = 0
    setPadding(dp(14), dp(8), dp(14), dp(8))
    setOnClickListener { onClick() }
}

fun Context.column(vararg children: View) = LinearLayout(this).apply {
    orientation = LinearLayout.VERTICAL
    children.forEach { addView(it) }
}

/** Hàng nút chia đều chiều rộng. */
fun Context.row(vararg children: View) = LinearLayout(this).apply {
    gravity = Gravity.CENTER_VERTICAL
    children.forEachIndexed { i, v -> addView(v, LinearLayout.LayoutParams(0, MATCH_PARENT, 1f).apply { if (i > 0) marginStart = dp(10) }) }
}

/** Dòng chọn giá trị bằng nút trừ và cộng, dùng được cả cảm ứng lẫn điều khiển tivi. */
fun Context.stepper(label: String, value: () -> String, change: (Int) -> Unit): View {
    val v = text(value(), 18f, bold = true).apply { gravity = Gravity.CENTER }
    fun step(sign: String, by: Int, desc: String) = button(sign) { change(by); v.text = value() }
        .apply { textSize = 22f; contentDescription = "$desc $label" }
    return LinearLayout(this).apply {
        gravity = Gravity.CENTER_VERTICAL
        addView(text(label, 16f), lp(0, WRAP_CONTENT, weight = 1f))
        addView(step("−", -1, "Giảm"), lp(dp(52), dp(52)))
        addView(v, lp(dp(104), WRAP_CONTENT))
        addView(step("+", 1, "Tăng"), lp(dp(52), dp(52)))
    }
}

/** Bàn phím PIN. submit trả về null nếu chấp nhận, ngược lại là câu báo lỗi. */
@SuppressLint("ViewConstructor")
class PinPad(ctx: Context, title: String, onCancel: (() -> Unit)?, private val submit: (String) -> String?) : LinearLayout(ctx) {
    private var pin = ""
    private val dots = ctx.text("", 26f, ACCENT, true).apply { gravity = Gravity.CENTER; minHeight = ctx.dp(38) }
    private val error = ctx.text("", 14f, DANGER).apply { gravity = Gravity.CENTER; minHeight = ctx.dp(22) }
    private val first: View

    init {
        orientation = VERTICAL
        gravity = Gravity.CENTER_HORIZONTAL
        addView(ctx.text(title, 18f, bold = true).apply { gravity = Gravity.CENTER })
        addView(dots)
        addView(error)
        val grid = GridLayout(ctx).apply { columnCount = 3 }
        val keys = (1..9).map { it.toString() } + listOf("Xóa", "0", "OK")
        val views = keys.map { k ->
            ctx.button(k, primary = k == "OK") { press(k) }.also {
                grid.addView(it, GridLayout.LayoutParams().apply {
                    width = ctx.dp(80); height = ctx.dp(50)
                    setMargins(ctx.dp(4), ctx.dp(4), ctx.dp(4), ctx.dp(4))
                })
            }
        }
        first = views[4]
        addView(grid, lp(WRAP_CONTENT, WRAP_CONTENT, ctx.dp(4)))
        if (onCancel != null) addView(ctx.button("Quay lại", onClick = onCancel), lp(ctx.dp(256), WRAP_CONTENT, ctx.dp(6)))
        draw()
    }

    fun focus() = first.requestFocus()

    fun press(k: String) {
        when (k) {
            "Xóa" -> pin = pin.dropLast(1)
            "OK" -> {
                val e = if (pin.length < 4) "Mã PIN gồm 4 đến 6 số" else submit(pin)
                pin = ""
                draw()
                error.text = e ?: ""
                return
            }
            else -> if (pin.length < 6) pin += k
        }
        error.text = ""
        draw()
    }

    private fun draw() { dots.text = if (pin.isEmpty()) "" else "● ".repeat(pin.length).trim() }
}
