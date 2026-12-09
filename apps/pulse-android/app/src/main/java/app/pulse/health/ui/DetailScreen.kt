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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.pulse.health.model.DaySummary
import app.pulse.health.model.MINUTES_PER_DAY
import app.pulse.health.model.Workout
import app.pulse.health.score.DayScores
import app.pulse.health.score.Score
import app.pulse.health.score.ScoreEngine
import java.time.LocalDate
import kotlin.math.roundToInt

private const val TREND_WEEK = 7
private const val TREND_MONTH = 30
private val ZONE_NAMES = listOf("Rest", "Zone 1", "Zone 2", "Zone 3", "Zone 4", "Zone 5")
private val ZONE_COLORS = listOf(Pal.Line, Pal.Sleep, Pal.Energy, Pal.Recovery, Pal.Warn, Pal.Bad)

@Composable
fun DetailScreen(
    state: UiState,
    kind: ScoreKind,
    onBack: () -> Unit,
    onSelect: (LocalDate) -> Unit,
    onMetric: (MetricKind) -> Unit,
    onWorkout: (LocalDate, Workout) -> Unit,
) {
    val day = state.day
    val scores = state.dayScores
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(Dim.Pad),
        verticalArrangement = Arrangement.spacedBy(Dim.Gap),
    ) {
        BackTitle(kind.title, onBack)
        DateHeader(state, onSelect)

        if (scores == null) {
            PCard { EmptyNote("No data for this day.") }
            return@Column
        }
        when (kind) {
            ScoreKind.STRAIN -> StrainDetail(state, day, scores, onMetric, onWorkout)
            ScoreKind.RECOVERY -> RecoveryDetail(state, day, scores, onMetric)
            ScoreKind.SLEEP -> SleepDetail(state, day, scores, onMetric)
            ScoreKind.STRESS -> StressDetail(scores)
        }
    }
}

@Composable
private fun Hero(score: Score, color: Color, caption: String) {
    PCard {
        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
            Ring(score.value, color, 150.dp, 14.dp) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(score.value?.let { "$it%" } ?: "–", fontSize = 36.sp, fontWeight = FontWeight.Bold)
                    Label(caption)
                }
            }
            Spacer(Modifier.height(10.dp))
            Pill(score.label, color)
        }
    }
}

@Composable
private fun WhyCard(score: Score, color: Color, showQuality: Boolean = true) {
    PCard {
        Text("Why this score", fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
        Spacer(Modifier.height(4.dp))
        if (score.contributors.isEmpty()) EmptyNote("Nothing to show yet.")
        score.contributors.forEach { c ->
            Spacer(Modifier.height(10.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text(c.label, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                Text(c.value, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Label(c.baseline)
                Label("${(c.weight * 100).roundToInt()}% of score")
            }
            Spacer(Modifier.height(5.dp))
            MeterBar(if (showQuality) c.quality.toFloat() else c.weight.toFloat(), color)
        }
        if (score.missing.isNotEmpty()) {
            Spacer(Modifier.height(12.dp))
            EmptyNote("Missing today: ${score.missing.joinToString(", ")}. The score uses what is available.")
        }
    }
}

@Composable
private fun TrendCard(title: String, state: UiState, color: Color, maxValue: Float?, pick: (LocalDate) -> Float?) {
    var range by remember { mutableStateOf(TREND_WEEK) }
    val dates = (range - 1 downTo 0).map { state.selected.minusDays(it.toLong()) }
    val values = dates.map(pick)
    PCard {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text(title, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
            Row(Modifier.clip(RoundedCornerShape(50)).background(Pal.Bg)) {
                listOf(TREND_WEEK to "W", TREND_MONTH to "M").forEach { (n, label) ->
                    Text(
                        label, fontSize = 13.sp, fontWeight = FontWeight.SemiBold,
                        color = if (range == n) Color.White else Pal.Muted,
                        modifier = Modifier.clip(RoundedCornerShape(50))
                            .background(if (range == n) Pal.Ink else Color.Transparent)
                            .clickable { range = n }.padding(horizontal = 14.dp, vertical = 5.dp),
                    )
                }
            }
        }
        val known = values.filterNotNull()
        Spacer(Modifier.height(4.dp))
        Label(if (known.isEmpty()) "No data in this period" else "Average ${known.average().roundToInt()} over ${known.size} days")
        Spacer(Modifier.height(10.dp))
        BarChart(values, color, maxValue = maxValue)
    }
}

@Composable
private fun TwoTiles(
    aLabel: String, aValue: String, bLabel: String, bValue: String,
    onA: (() -> Unit)? = null, onB: (() -> Unit)? = null,
) {
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        listOf(Triple(aLabel, aValue, onA), Triple(bLabel, bValue, onB)).forEach { (label, value, onClick) ->
            PCard(Modifier.weight(1f), onClick = onClick) {
                Label(if (onClick != null) "$label ›" else label)
                Text(value, fontSize = 22.sp, fontWeight = FontWeight.SemiBold)
            }
        }
    }
}

@Composable
private fun StrainDetail(
    state: UiState, day: DaySummary?, scores: DayScores,
    onMetric: (MetricKind) -> Unit, onWorkout: (LocalDate, Workout) -> Unit,
) {
    Hero(scores.strain, Pal.Strain, "strain")
    TwoTiles(
        "Target today", scores.strainTarget?.let { "${it.first}–${it.last}%" } ?: "–",
        "Active energy", day?.activeKcal?.let { "${it.roundToInt()} kcal" } ?: "–",
        onB = { onMetric(MetricKind.ACTIVE_KCAL) },
    )
    val zones = scores.zoneMinutes
    PCard {
        Text("Heart rate zones", fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
        Spacer(Modifier.height(6.dp))
        if (zones == null) {
            EmptyNote("No heart-rate samples for this day.")
        } else {
            val top = zones.drop(1).maxOrNull()?.coerceAtLeast(1) ?: 1
            for (z in zones.lastIndex downTo 1) {
                Row(Modifier.padding(vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(ZONE_NAMES[z], fontSize = 13.sp, modifier = Modifier.width(58.dp))
                    MeterBar(zones[z].toFloat() / top, ZONE_COLORS[z], Modifier.weight(1f))
                    Text("${zones[z]} min", fontSize = 13.sp, color = Pal.Muted, modifier = Modifier.width(64.dp).padding(start = 8.dp))
                }
            }
            Label("Zones are shares of your max heart rate (${state.profile.maxHr} bpm).")
        }
    }
    WhyCard(scores.strain, Pal.Strain, showQuality = false)
    if (day != null && day.workouts.isNotEmpty()) {
        SectionTitle("Activities")
        day.workouts.forEach { w -> WorkoutRow(w) { onWorkout(day.date, w) } }
    }
    TrendCard("Strain trend", state, Pal.Strain, 100f) { d -> state.scores[d]?.strain?.value?.toFloat() }
    TrendCard("Steps", state, Pal.Energy, null) { d -> state.days.firstOrNull { it.date == d }?.steps?.toFloat() }
}

@Composable
private fun RecoveryDetail(state: UiState, day: DaySummary?, scores: DayScores, onMetric: (MetricKind) -> Unit) {
    val color = recoveryColor(scores.recovery.value)
    Hero(scores.recovery, color, "recovered")
    TwoTiles(
        "HRV", day?.hrv?.let { "${it.roundToInt()} ms" } ?: "–",
        "Resting HR", day?.restingHr?.let { "${it.roundToInt()} bpm" } ?: "–",
        onA = { onMetric(MetricKind.HRV) }, onB = { onMetric(MetricKind.RESTING_HR) },
    )
    PCard {
        Text(scores.summaryTitle, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
        Spacer(Modifier.height(2.dp))
        Body(scores.summary, Pal.Muted)
    }
    WhyCard(scores.recovery, color)
    TrendCard("Recovery trend", state, Pal.Recovery, 100f) { d -> state.scores[d]?.recovery?.value?.toFloat() }
    TrendCard("HRV (ms)", state, Pal.Sleep, null) { d -> state.days.firstOrNull { it.date == d }?.hrv?.toFloat() }
    TrendCard("Resting HR (bpm)", state, Pal.Stress, null) { d -> state.days.firstOrNull { it.date == d }?.restingHr?.toFloat() }
}

@Composable
private fun SleepDetail(state: UiState, day: DaySummary?, scores: DayScores, onMetric: (MetricKind) -> Unit) {
    Hero(scores.sleep, Pal.Sleep, "quality")
    val s = day?.sleep
    TwoTiles(
        "Time in bed", s?.let { ScoreEngine.fmtDuration(it.inBedMin) } ?: "–",
        "Time asleep", s?.let { ScoreEngine.fmtDuration(it.asleepMin) } ?: "–",
        onB = { onMetric(MetricKind.SLEEP) },
    )
    if (s != null) {
        PCard {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Column {
                    Label("Fell asleep")
                    Text(ScoreEngine.fmtClock(Math.floorMod(s.startMin, MINUTES_PER_DAY.toLong())), fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
                }
                Column(horizontalAlignment = Alignment.End) {
                    Label("Woke up")
                    Text(ScoreEngine.fmtClock(Math.floorMod(s.endMin, MINUTES_PER_DAY.toLong())), fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
                }
            }
            Spacer(Modifier.height(12.dp))
            val stages = listOf(
                Triple("Deep", s.deepMin, Pal.Deep),
                Triple("REM", s.remMin, Pal.Rem),
                Triple("Light", s.lightMin, Pal.Light),
                Triple("Awake", s.awakeMin, Pal.Awake),
            )
            val total = stages.sumOf { it.second }.coerceAtLeast(1)
            Row(Modifier.fillMaxWidth().height(14.dp).clip(RoundedCornerShape(50))) {
                stages.filter { it.second > 0 }.forEach { (_, minutes, c) ->
                    Box(Modifier.weight(minutes.toFloat()).height(14.dp).background(c))
                }
            }
            Spacer(Modifier.height(10.dp))
            stages.forEach { (name, minutes, c) ->
                Row(Modifier.padding(vertical = 3.dp), verticalAlignment = Alignment.CenterVertically) {
                    Dot(c)
                    Spacer(Modifier.width(8.dp))
                    Text(name, fontSize = 14.sp, modifier = Modifier.weight(1f))
                    Text(ScoreEngine.fmtDuration(minutes), fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                    Text("${minutes * 100 / total}%", fontSize = 13.sp, color = Pal.Muted, modifier = Modifier.width(48.dp).padding(start = 8.dp))
                }
            }
        }
    }
    PCard {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text("Tonight's sleep needed", fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
            Text(ScoreEngine.fmtDuration(scores.sleepNeedMin), fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = Pal.Sleep)
        }
        Label("Your goal of ${ScoreEngine.fmtDuration(state.profile.sleepGoalMin)} plus part of the last week's shortfall.")
    }
    WhyCard(scores.sleep, Pal.Sleep)
    TrendCard("Sleep score trend", state, Pal.Sleep, 100f) { d -> state.scores[d]?.sleep?.value?.toFloat() }
    TrendCard("Time asleep (minutes)", state, Pal.Deep, null) { d -> state.days.firstOrNull { it.date == d }?.sleep?.asleepMin?.toFloat() }
}

@Composable
private fun StressDetail(scores: DayScores) {
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        PCard(Modifier.weight(1f)) {
            Label("Stress now")
            Text(scores.stressNow?.toString() ?: "–", fontSize = 30.sp, fontWeight = FontWeight.Bold, color = Pal.Stress)
            Label(
                when (val v = scores.stressNow) {
                    null -> "No heart-rate data"
                    else -> if (v >= 67) "High" else if (v >= 34) "Medium" else "Low"
                },
            )
        }
        PCard(Modifier.weight(1f)) {
            Label("Energy bank")
            Text(scores.energyNow?.let { "$it%" } ?: "–", fontSize = 30.sp, fontWeight = FontWeight.Bold, color = Pal.Energy)
            val start = scores.energyHourly.firstOrNull { it != null }
            Label(if (start != null && scores.energyNow != null) "Started the day at $start%" else "Needs sleep or recovery data")
        }
    }
    PCard {
        Text("Energy through the day", fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
        Spacer(Modifier.height(8.dp))
        LineChart(scores.energyHourly.map { it?.toFloat() }, Pal.Energy, fixedMin = 0f, fixedMax = 100f)
        Spacer(Modifier.height(14.dp))
        Text("Stress through the day", fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
        Spacer(Modifier.height(8.dp))
        BarChart(scores.stressHourly.map { it?.toFloat() }, Pal.Stress, maxValue = 100f, chartHeight = 70.dp)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            listOf("12 AM", "6 AM", "12 PM", "6 PM", "11 PM").forEach { Label(it) }
        }
    }
    PCard {
        Text("How these work", fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
        Spacer(Modifier.height(4.dp))
        Body("Stress is how far your heart rate sits above your resting baseline each hour. Workouts raise it too, so read it alongside Strain.", Pal.Muted)
        Spacer(Modifier.height(6.dp))
        Body("Energy starts from last night's sleep and this morning's recovery, then drains through the day, faster in stressful hours.", Pal.Muted)
    }
}
