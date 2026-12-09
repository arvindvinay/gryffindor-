package app.pulse.health.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Pulse's own palette. */
object Pal {
    val Bg = Color(0xFFF3F4F8)
    val Card = Color(0xFFFFFFFF)
    val Ink = Color(0xFF14161C)
    val Muted = Color(0xFF7A808C)
    val Line = Color(0xFFE6E8EE)
    val Strain = Color(0xFFF08A2E)
    val Recovery = Color(0xFF34B36A)
    val Sleep = Color(0xFF5B6BF0)
    val Stress = Color(0xFFE5556B)
    val Energy = Color(0xFF2FB8A6)
    val Warn = Color(0xFFE0A62B)
    val Bad = Color(0xFFE5556B)
    val Deep = Color(0xFF3B46B8)
    val Rem = Color(0xFF8A93F5)
    val Light = Color(0xFFBFC5FA)
    val Awake = Color(0xFFF2B36B)
}

object Dim {
    val Pad = 16.dp
    val Gap = 12.dp
    val Radius = 22.dp
    val Small = 8.dp
}

private const val FULL_CIRCLE = 360f
private const val RING_START_ANGLE = -90f
private const val TRACK_ALPHA = 0.15f

@Composable
fun PulseTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = lightColorScheme(
            primary = Pal.Ink,
            onPrimary = Color.White,
            background = Pal.Bg,
            onBackground = Pal.Ink,
            surface = Pal.Card,
            onSurface = Pal.Ink,
            surfaceVariant = Pal.Line,
            secondaryContainer = Pal.Line,
            onSecondaryContainer = Pal.Ink,
        ),
        content = content,
    )
}

fun recoveryColor(value: Int?): Color = when {
    value == null -> Pal.Muted
    value >= 67 -> Pal.Recovery
    value >= 34 -> Pal.Warn
    else -> Pal.Bad
}

@Composable
fun PCard(
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    val base = modifier
        .fillMaxWidth()
        .clip(RoundedCornerShape(Dim.Radius))
        .background(Pal.Card)
    val clickable = if (onClick != null) base.clickable(onClick = onClick) else base
    Column(clickable.padding(Dim.Pad), content = content)
}

@Composable
fun SectionTitle(text: String, trailing: String? = null) {
    Row(
        Modifier.fillMaxWidth().padding(top = 6.dp, start = 4.dp, end = 4.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(text, fontSize = 17.sp, fontWeight = FontWeight.SemiBold, color = Pal.Ink)
        if (trailing != null) Text(trailing, fontSize = 13.sp, color = Pal.Muted)
    }
}

@Composable
fun Label(text: String) {
    Text(text, fontSize = 12.sp, color = Pal.Muted)
}

@Composable
fun Body(text: String, color: Color = Pal.Ink) {
    Text(text, fontSize = 14.sp, lineHeight = 20.sp, color = color)
}

@Composable
fun Pill(text: String, color: Color) {
    Box(
        Modifier.clip(RoundedCornerShape(50)).background(color.copy(alpha = 0.14f)).padding(horizontal = 10.dp, vertical = 4.dp),
    ) {
        Text(text, fontSize = 12.sp, fontWeight = FontWeight.Medium, color = color)
    }
}

@Composable
fun Dot(color: Color, diameter: Dp = 8.dp) {
    Box(Modifier.size(diameter).clip(CircleShape).background(color))
}

@Composable
fun Ring(
    value: Int?,
    color: Color,
    diameter: Dp,
    thickness: Dp,
    content: @Composable () -> Unit,
) {
    Box(Modifier.size(diameter), contentAlignment = Alignment.Center) {
        Canvas(Modifier.fillMaxSize()) {
            val sw = thickness.toPx()
            val arc = Size(size.width - sw, size.height - sw)
            val topLeft = Offset(sw / 2, sw / 2)
            drawArc(color.copy(alpha = TRACK_ALPHA), RING_START_ANGLE, FULL_CIRCLE, false, topLeft, arc, style = Stroke(sw))
            if (value != null && value > 0) {
                drawArc(
                    color, RING_START_ANGLE, FULL_CIRCLE * value.coerceIn(0, 100) / 100f, false, topLeft, arc,
                    style = Stroke(sw, cap = StrokeCap.Round),
                )
            }
        }
        content()
    }
}

@Composable
fun ScoreRing(label: String, value: Int?, color: Color, diameter: Dp = 92.dp, onClick: (() -> Unit)? = null) {
    val mod = if (onClick != null) {
        Modifier.testTag("ring-$label").clip(RoundedCornerShape(Dim.Radius)).clickable(onClick = onClick)
    } else Modifier
    Column(mod.padding(6.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Ring(value, color, diameter, 9.dp) {
            Text(
                if (value != null) "$value%" else "–",
                fontSize = 22.sp, fontWeight = FontWeight.Bold, color = Pal.Ink,
            )
        }
        Spacer(Modifier.height(6.dp))
        Text(if (onClick != null) "$label ›" else label, fontSize = 13.sp, color = Pal.Muted)
    }
}

/** Bars from zero. Null entries leave a gap. The last bar is drawn in full colour. */
@Composable
fun BarChart(values: List<Float?>, color: Color, modifier: Modifier = Modifier, maxValue: Float? = null, chartHeight: Dp = 90.dp) {
    Canvas(modifier.fillMaxWidth().height(chartHeight)) {
        if (values.isEmpty()) return@Canvas
        val top = maxValue ?: (values.filterNotNull().maxOrNull() ?: 1f).coerceAtLeast(1f)
        val slot = size.width / values.size
        val barWidth = slot * 0.62f
        values.forEachIndexed { i, v ->
            if (v == null) return@forEachIndexed
            val h = (v / top).coerceIn(0f, 1f) * size.height
            val barColor = if (i == values.lastIndex) color else color.copy(alpha = 0.45f)
            drawRoundRect(
                barColor,
                topLeft = Offset(i * slot + (slot - barWidth) / 2, size.height - h),
                size = Size(barWidth, h.coerceAtLeast(2f)),
                cornerRadius = CornerRadius(barWidth / 3, barWidth / 3),
            )
        }
    }
}

/** A line through the known points, scaled to their own range. */
@Composable
fun LineChart(values: List<Float?>, color: Color, modifier: Modifier = Modifier, chartHeight: Dp = 70.dp, fixedMax: Float? = null, fixedMin: Float? = null) {
    Canvas(modifier.fillMaxWidth().height(chartHeight)) {
        val known = values.filterNotNull()
        if (known.size < 2) return@Canvas
        val lo = fixedMin ?: known.min()
        val hi = fixedMax ?: known.max()
        val span = (hi - lo).takeIf { it > 0f } ?: 1f
        val stepX = size.width / (values.size - 1).coerceAtLeast(1)
        val pad = 4.dp.toPx()
        val path = Path()
        var started = false
        var lastPoint = Offset.Zero
        values.forEachIndexed { i, v ->
            if (v == null) return@forEachIndexed
            val x = i * stepX
            val y = pad + (1 - (v - lo) / span) * (size.height - 2 * pad)
            if (!started) {
                path.moveTo(x, y)
                started = true
            } else path.lineTo(x, y)
            lastPoint = Offset(x, y)
        }
        drawPath(path, color, style = Stroke(2.5.dp.toPx(), cap = StrokeCap.Round))
        drawCircle(color, 4.dp.toPx(), lastPoint)
    }
}

@Composable
fun MeterBar(fraction: Float, color: Color, modifier: Modifier = Modifier, barHeight: Dp = 8.dp) {
    Box(modifier.fillMaxWidth().height(barHeight).clip(RoundedCornerShape(50)).background(Pal.Line)) {
        Box(
            Modifier.fillMaxWidth(fraction.coerceIn(0f, 1f)).height(barHeight)
                .clip(RoundedCornerShape(50)).background(color),
        )
    }
}

@Composable
fun StatTile(
    label: String,
    value: String,
    status: String?,
    statusColor: Color,
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
) {
    val shaped = modifier.clip(RoundedCornerShape(18.dp)).background(Pal.Bg)
    val tappable = if (onClick != null) shaped.testTag("tile-$label").clickable(onClick = onClick) else shaped
    Column(tappable.padding(12.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Label(label)
            if (onClick != null) Text("›", fontSize = 14.sp, color = Pal.Muted)
        }
        Spacer(Modifier.height(4.dp))
        Text(value, fontSize = 20.sp, fontWeight = FontWeight.SemiBold, color = Pal.Ink)
        if (status != null) {
            Spacer(Modifier.height(4.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Dot(statusColor, 7.dp)
                Spacer(Modifier.width(5.dp))
                Text(status, fontSize = 12.sp, color = Pal.Muted)
            }
        }
    }
}

/** Marks a row or card that opens another page. */
@Composable
fun Chevron() {
    Text("›", fontSize = 22.sp, color = Pal.Muted)
}

@Composable
fun EmptyNote(text: String) {
    Text(text, fontSize = 13.sp, color = Pal.Muted, textAlign = TextAlign.Start, lineHeight = 18.sp)
}
