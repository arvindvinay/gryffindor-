package app.pulse.health.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.pulse.health.model.DaySummary
import app.pulse.health.model.MINUTES_PER_DAY
import app.pulse.health.model.Workout
import app.pulse.health.score.ScoreEngine
import java.time.LocalDate
import kotlin.math.roundToInt

private const val MINUTES_PER_HOUR = 60.0
private const val METERS_PER_KM = 1000.0
private const val RECENT_DAYS = 14

/** Chart ranges offered on a metric page, in days. */
private enum class Range(val days: Int, val label: String) {
    WEEK(7, "W"),
    MONTH(30, "M"),
    QUARTER(90, "3M"),
}

/** A single daily measurement that has its own page. */
enum class MetricKind(
    val title: String,
    val unit: String,
    val decimals: Int,
    /** Null when neither direction is simply better. */
    val higherIsBetter: Boolean?,
    val color: Color,
    /** Daily totals read best as bars; body signals as a line. */
    val bars: Boolean,
    val about: String,
    val pick: (DaySummary) -> Double?,
) {
    RESTING_HR(
        "Resting HR", "bpm", 0, false, Pal.Stress, false,
        "Your lowest steady heart rate of the day, usually during sleep. A lower value against your own baseline points to good recovery; a jump of several beats often follows hard training, poor sleep, alcohol or the start of an illness.",
        { it.restingHr },
    ),
    HRV(
        "HRV", "ms", 0, true, Pal.Sleep, false,
        "Heart rate variability is the beat-to-beat variation in your pulse, measured overnight. Higher than your own baseline means your body is recovered and ready; lower means it is still under load. Compare only against yourself, not other people.",
        { it.hrv },
    ),
    RESP_RATE(
        "Respiratory rate", "rpm", 1, null, Pal.Energy, false,
        "Breaths per minute during sleep. It is normally very stable, so a clear rise against your baseline is worth noticing.",
        { it.respRate },
    ),
    SPO2(
        "Blood oxygen", "%", 1, null, Pal.Recovery, false,
        "Overnight blood oxygen saturation. Wrist readings are approximate and vary with fit and movement.",
        { it.spo2 },
    ),
    SLEEP(
        "Sleep", "h", 1, true, Pal.Deep, true,
        "Hours actually asleep, not just in bed. Open the Sleep ring on Home for stages, timing and the score.",
        { it.sleep?.let { s -> s.asleepMin / MINUTES_PER_HOUR } },
    ),
    STEPS(
        "Steps", "", 0, true, Pal.Energy, true,
        "Steps counted across the whole day by your watch or phone.",
        { it.steps?.toDouble() },
    ),
    ACTIVE_KCAL(
        "Active energy", "kcal", 0, true, Pal.Strain, true,
        "Energy burned through movement and exercise, on top of what your body uses at rest.",
        { it.activeKcal },
    ),
    DISTANCE(
        "Distance", "km", 1, true, Pal.Strain, true,
        "Distance covered on foot across the day.",
        { it.distanceM?.let { m -> m / METERS_PER_KM } },
    ),
    WEIGHT(
        "Weight", "kg", 1, null, Pal.Strain, false,
        "Body weight from a connected scale or manual entries in your health app.",
        { it.weightKg },
    ),
    ;

    fun number(value: Double): String =
        if (decimals == 0) "%,d".format(value.roundToInt()) else "%.${decimals}f".format(value)

    fun text(value: Double?): String = when {
        value == null -> "–"
        unit.isEmpty() -> number(value)
        else -> "${number(value)} $unit"
    }
}

@Composable
fun BackTitle(title: String, onBack: () -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(
            "‹", fontSize = 30.sp,
            modifier = Modifier.testTag("back").clip(CircleShape).clickable(onClick = onBack).padding(horizontal = 12.dp),
        )
        Text(title, fontSize = 24.sp, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun RangeToggle(selected: Range, onPick: (Range) -> Unit) {
    Row(Modifier.clip(RoundedCornerShape(50)).background(Pal.Bg)) {
        Range.entries.forEach { r ->
            Text(
                r.label, fontSize = 13.sp, fontWeight = FontWeight.SemiBold,
                color = if (selected == r) Color.White else Pal.Muted,
                modifier = Modifier.testTag("range-${r.label}").clip(RoundedCornerShape(50))
                    .background(if (selected == r) Pal.Ink else Color.Transparent)
                    .clickable { onPick(r) }.padding(horizontal = 14.dp, vertical = 5.dp),
            )
        }
    }
}

@Composable
fun MetricDetailScreen(state: UiState, kind: MetricKind, onBack: () -> Unit, onSelect: (LocalDate) -> Unit) {
    var range by remember { mutableStateOf(Range.MONTH) }
    val byDate = remember(state.days) { state.days.associateBy { it.date } }
    val value = state.day?.let(kind.pick)
    val baseline = baselineOf(state.days, state.selected, kind.pick)
    val (status, statusColor) = statusAgainst(value, baseline, kind.higherIsBetter)

    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(Dim.Pad),
        verticalArrangement = Arrangement.spacedBy(Dim.Gap),
    ) {
        BackTitle(kind.title, onBack)
        DateHeader(state, onSelect)

        PCard {
            Label(dateLabel(state.selected, state.today))
            Text(kind.text(value), fontSize = 40.sp, fontWeight = FontWeight.Bold, color = kind.color)
            if (status != null) {
                Spacer(Modifier.height(6.dp))
                Pill(if (baseline == null) status else "$status vs your baseline of ${kind.text(baseline)}", statusColor)
            } else {
                Label("No reading for this day. Pick another day below.")
            }
        }

        val dates = (range.days - 1 downTo 0).map { state.selected.minusDays(it.toLong()) }
        val series = dates.map { d -> byDate[d]?.let(kind.pick) }
        val known = series.filterNotNull()
        PCard {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text("Trend", fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                RangeToggle(range) { range = it }
            }
            Spacer(Modifier.height(4.dp))
            Label(if (known.isEmpty()) "No readings in this period" else "${known.size} readings in the last ${range.days} days")
            Spacer(Modifier.height(10.dp))
            val points = series.map { it?.toFloat() }
            if (kind.bars) BarChart(points, kind.color) else LineChart(points, kind.color, chartHeight = 90.dp)
        }

        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            StatTile("Average", kind.text(known.takeIf { it.isNotEmpty() }?.average()), null, Pal.Muted, Modifier.weight(1f))
            StatTile("Lowest", kind.text(known.minOrNull()), null, Pal.Muted, Modifier.weight(1f))
            StatTile("Highest", kind.text(known.maxOrNull()), null, Pal.Muted, Modifier.weight(1f))
        }

        SectionTitle("Recent days", "tap to open a day")
        PCard {
            (0 until RECENT_DAYS).forEach { back ->
                val date = state.today.minusDays(back.toLong())
                val isSelected = date == state.selected
                Row(
                    Modifier.fillMaxWidth().testTag("day-$back").clip(RoundedCornerShape(12.dp))
                        .background(if (isSelected) Pal.Bg else Color.Transparent)
                        .clickable { onSelect(date) }.padding(horizontal = 8.dp, vertical = 9.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(dateLabel(date, state.today), fontSize = 14.sp, fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Normal)
                    Text(kind.text(byDate[date]?.let(kind.pick)), fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }

        PCard {
            Text("About this metric", fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.height(4.dp))
            Body(kind.about, Pal.Muted)
        }
    }
}

@Composable
fun WorkoutDetailScreen(state: UiState, date: LocalDate, workout: Workout, onBack: () -> Unit) {
    val scores = state.scores[date]
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(Dim.Pad),
        verticalArrangement = Arrangement.spacedBy(Dim.Gap),
    ) {
        BackTitle(workout.type, onBack)
        PCard {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(56.dp).clip(CircleShape).background(Pal.Strain.copy(alpha = 0.15f)), contentAlignment = Alignment.Center) {
                    Text(workoutEmoji(workout.type), fontSize = 26.sp)
                }
                Spacer(Modifier.width(14.dp))
                Column {
                    Text(ScoreEngine.fmtDuration(workout.durationMin), fontSize = 30.sp, fontWeight = FontWeight.Bold)
                    Label("${dateLabel(date, state.today)} · started ${ScoreEngine.fmtClock(workout.startMin % MINUTES_PER_DAY)}")
                }
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            StatTile("Energy", workout.kcal?.let { "${it.roundToInt()} kcal" } ?: "–", null, Pal.Muted, Modifier.weight(1f))
            StatTile("Average HR", workout.avgHr?.let { "$it bpm" } ?: "–", null, Pal.Muted, Modifier.weight(1f))
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            val perMinute = workout.kcal?.takeIf { workout.durationMin > 0 }?.let { it / workout.durationMin }
            StatTile("Burn rate", perMinute?.let { "${"%.1f".format(it)} kcal/min" } ?: "–", null, Pal.Muted, Modifier.weight(1f))
            val zone = workout.avgHr?.let { ScoreEngine.zoneOf(it, state.profile.maxHr) }
            StatTile("Average zone", zone?.let { if (it == 0) "Below zone 1" else "Zone $it" } ?: "–", null, Pal.Muted, Modifier.weight(1f))
        }
        PCard {
            Text("That day", fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.height(6.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Body("Strain for the day")
                Text(scores?.strain?.value?.let { "$it% · ${scores.strain.label}" } ?: "–", fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
            }
            Spacer(Modifier.height(4.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Body("Recovery that morning")
                Text(scores?.recovery?.value?.let { "$it%" } ?: "–", fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
            }
            if (workout.source.isNotEmpty()) {
                Spacer(Modifier.height(8.dp))
                Label("Recorded by ${sourceLabel(workout.source)}")
            }
        }
    }
}
