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
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.pulse.health.model.DaySummary
import app.pulse.health.model.Source
import app.pulse.health.model.Workout
import app.pulse.health.score.ScoreEngine
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import kotlin.math.roundToInt

enum class ScoreKind(val title: String) {
    STRAIN("Strain"),
    RECOVERY("Recovery"),
    SLEEP("Sleep"),
    STRESS("Stress & Energy"),
}

private val HEADER_FORMAT: DateTimeFormatter = DateTimeFormatter.ofPattern("EEE, MMM d")
private const val BASELINE_DAYS = 30
private const val BASELINE_MIN_SAMPLES = 3
private const val BASELINE_TOLERANCE = 0.07

fun dateLabel(date: LocalDate, today: LocalDate): String = when (date) {
    today -> "Today, ${date.format(DateTimeFormatter.ofPattern("MMM d"))}"
    today.minusDays(1) -> "Yesterday, ${date.format(DateTimeFormatter.ofPattern("MMM d"))}"
    else -> date.format(HEADER_FORMAT)
}

/** Mean of a metric over the days before [date], or null until there are enough samples. */
fun baselineOf(days: List<DaySummary>, date: LocalDate, pick: (DaySummary) -> Double?): Double? {
    val values = days.filter { it.date.isBefore(date) }.takeLast(BASELINE_DAYS).mapNotNull(pick)
    return if (values.size >= BASELINE_MIN_SAMPLES) values.average() else null
}

/** "Normal", "Higher" or "Lower" against the personal baseline, with a colour. */
fun statusAgainst(value: Double?, baseline: Double?, higherIsBetter: Boolean?): Pair<String?, Color> {
    if (value == null) return null to Pal.Muted
    if (baseline == null) return "Building baseline" to Pal.Muted
    val ratio = value / baseline - 1
    return when {
        ratio > BASELINE_TOLERANCE -> "Higher" to when (higherIsBetter) {
            true -> Pal.Recovery
            false -> Pal.Warn
            null -> Pal.Muted
        }
        ratio < -BASELINE_TOLERANCE -> "Lower" to when (higherIsBetter) {
            true -> Pal.Warn
            false -> Pal.Recovery
            null -> Pal.Muted
        }
        else -> "Normal" to Pal.Recovery
    }
}

@Composable
fun DateHeader(state: UiState, onSelect: (LocalDate) -> Unit, trailing: @Composable () -> Unit = {}) {
    Row(
        Modifier.fillMaxWidth().padding(vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            "‹", fontSize = 28.sp, color = Pal.Ink,
            modifier = Modifier.clip(CircleShape).clickable { onSelect(state.selected.minusDays(1)) }.padding(horizontal = 10.dp),
        )
        Text(
            dateLabel(state.selected, state.today),
            fontSize = 20.sp, fontWeight = FontWeight.Bold, color = Pal.Ink,
            modifier = Modifier.weight(1f).clickable { onSelect(state.today) },
        )
        val canGoForward = state.selected.isBefore(state.today)
        Text(
            "›", fontSize = 28.sp, color = if (canGoForward) Pal.Ink else Pal.Line,
            modifier = Modifier.clip(CircleShape).clickable(enabled = canGoForward) { onSelect(state.selected.plusDays(1)) }.padding(horizontal = 10.dp),
        )
        trailing()
    }
}

@Composable
fun HomeScreen(
    state: UiState,
    onSelect: (LocalDate) -> Unit,
    onOpen: (ScoreKind) -> Unit,
    onSettings: () -> Unit,
) {
    val day = state.day
    val scores = state.dayScores
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(Dim.Pad),
        verticalArrangement = Arrangement.spacedBy(Dim.Gap),
    ) {
        DateHeader(state, onSelect) {
            Box(
                Modifier.size(38.dp).clip(CircleShape).background(Pal.Card).clickable(onClick = onSettings),
                contentAlignment = Alignment.Center,
            ) { Text("⚙️", fontSize = 18.sp) }
        }

        if (state.demo && !state.hasRealData) {
            Pill("Demo data — connect a source in Settings", Pal.Warn)
        }
        if (state.syncing) Pill("Syncing Health Connect…", Pal.Sleep)

        if (state.days.isEmpty()) {
            PCard(onClick = onSettings) {
                Text("No data yet", fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.height(6.dp))
                Body("Connect Health Connect or import an Apple Health export in Settings. Scores appear as soon as heart rate and sleep arrive.", Pal.Muted)
            }
            return@Column
        }

        PCard {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) {
                ScoreRing("Strain", scores?.strain?.value, Pal.Strain) { onOpen(ScoreKind.STRAIN) }
                ScoreRing("Recovery", scores?.recovery?.value, recoveryColor(scores?.recovery?.value)) { onOpen(ScoreKind.RECOVERY) }
                ScoreRing("Sleep", scores?.sleep?.value, Pal.Sleep) { onOpen(ScoreKind.SLEEP) }
            }
            if (scores != null) {
                Spacer(Modifier.height(10.dp))
                Text(scores.summaryTitle, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.height(2.dp))
                Body(scores.summary, Pal.Muted)
            }
        }

        if (scores != null && scores.plan.isNotEmpty()) {
            PCard {
                Text(if (state.selected == state.today) "Today's plan" else "Plan for this day", fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.height(8.dp))
                scores.plan.forEach { line ->
                    Row(Modifier.padding(vertical = 3.dp)) {
                        Box(Modifier.padding(top = 6.dp)) { Dot(Pal.Ink, 6.dp) }
                        Spacer(Modifier.width(10.dp))
                        Body(line)
                    }
                }
            }
        }

        SectionTitle("Stress & Energy")
        PCard(onClick = { onOpen(ScoreKind.STRESS) }) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Column {
                    Label("Stress now")
                    Text(scores?.stressNow?.toString() ?: "–", fontSize = 26.sp, fontWeight = FontWeight.Bold)
                }
                val known = scores?.stressHourly?.filterNotNull().orEmpty()
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Label("Highest")
                    Text(known.maxOrNull()?.toString() ?: "–", fontSize = 18.sp, fontWeight = FontWeight.SemiBold, color = Pal.Stress)
                }
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Label("Lowest")
                    Text(known.minOrNull()?.toString() ?: "–", fontSize = 18.sp, fontWeight = FontWeight.SemiBold, color = Pal.Sleep)
                }
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Label("Average")
                    Text(if (known.isEmpty()) "–" else known.average().roundToInt().toString(), fontSize = 18.sp, fontWeight = FontWeight.SemiBold, color = Pal.Warn)
                }
            }
            Spacer(Modifier.height(12.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("⚡", fontSize = 14.sp)
                Spacer(Modifier.width(8.dp))
                MeterBar((scores?.energyNow ?: 0) / 100f, Pal.Energy, Modifier.weight(1f), 10.dp)
                Spacer(Modifier.width(10.dp))
                Text(scores?.energyNow?.let { "$it%" } ?: "–", fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
            }
        }

        SectionTitle("Health monitor")
        HealthMonitor(state, day)

        if (day != null && day.workouts.isNotEmpty()) {
            SectionTitle("Activities")
            day.workouts.forEach { WorkoutRow(it) }
        }

        Spacer(Modifier.height(4.dp))
        EmptyNote("Pulse is not a medical device and does not give medical advice.")
    }
}

@Composable
fun HealthMonitor(state: UiState, day: DaySummary?) {
    val days = state.days
    val date = state.selected
    data class Item(val label: String, val value: String, val status: String?, val color: Color)

    fun item(label: String, value: Double?, unit: String, decimals: Int, higherIsBetter: Boolean?, pick: (DaySummary) -> Double?): Item {
        val (status, color) = statusAgainst(value, baselineOf(days, date, pick), higherIsBetter)
        val text = when {
            value == null -> "–"
            decimals == 0 -> "${value.roundToInt()} $unit"
            else -> "${"%.1f".format(value)} $unit"
        }
        return Item(label, text, status, color)
    }

    val items = listOf(
        item("Resting HR", day?.restingHr, "bpm", 0, false) { it.restingHr },
        item("HRV", day?.hrv, "ms", 0, true) { it.hrv },
        item("Respiratory rate", day?.respRate, "rpm", 1, null) { it.respRate },
        item("Blood oxygen", day?.spo2, "%", 1, null) { it.spo2 },
        Item("Sleep", day?.sleep?.let { ScoreEngine.fmtDuration(it.asleepMin) } ?: "–", null, Pal.Muted),
        Item("Steps", day?.steps?.let { "%,d".format(it) } ?: "–", null, Pal.Muted),
    )
    PCard {
        items.chunked(2).forEachIndexed { i, pair ->
            if (i > 0) Spacer(Modifier.height(10.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                pair.forEach { StatTile(it.label, it.value, it.status, it.color, Modifier.weight(1f)) }
            }
        }
    }
}

@Composable
fun WorkoutRow(w: Workout) {
    PCard {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(40.dp).clip(CircleShape).background(Pal.Strain.copy(alpha = 0.15f)), contentAlignment = Alignment.Center) {
                Text(workoutEmoji(w.type), fontSize = 18.sp)
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(w.type, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                val bits = buildList {
                    add(ScoreEngine.fmtClock(w.startMin % 1440))
                    add(ScoreEngine.fmtDuration(w.durationMin))
                    w.kcal?.let { add("${it.roundToInt()} kcal") }
                    w.avgHr?.let { add("$it bpm avg") }
                }
                Label(bits.joinToString(" · "))
            }
        }
    }
}

fun workoutEmoji(type: String): String {
    val t = type.lowercase()
    return when {
        "run" in t -> "🏃"
        "walk" in t || "hik" in t -> "🚶"
        "ride" in t || "cycl" in t || "bik" in t -> "🚴"
        "swim" in t -> "🏊"
        "yoga" in t -> "🧘"
        "strength" in t || "weight" in t -> "🏋️"
        else -> "⚡"
    }
}

fun sourceLabel(source: String): String = when (source) {
    Source.HEALTH_CONNECT -> "Health Connect"
    Source.APPLE_HEALTH -> "Apple Health"
    Source.DEMO -> "Demo"
    else -> source
}
