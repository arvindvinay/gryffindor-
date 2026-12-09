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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.pulse.health.model.Answer
import app.pulse.health.model.Habit
import app.pulse.health.model.Habits
import app.pulse.health.model.Workout
import app.pulse.health.score.LoadStatus
import app.pulse.health.score.ScoreEngine
import java.time.LocalDate
import java.time.format.TextStyle
import java.util.Locale
import kotlin.math.roundToInt

private const val WEEK_DAYS = 7
private const val LOAD_TREND_DAYS = 28
private const val RECENT_WORKOUT_DAYS = 30
private const val INSIGHT_MIN_EACH = 5
private const val BIOLOGY_TREND_DAYS = 30
private const val BIOLOGY_MIN_SAMPLES = 3
private const val BIOLOGY_TREND_SHARE = 0.02
private val BIOLOGY_METRICS = listOf(
    MetricKind.HRV, MetricKind.RESTING_HR, MetricKind.SLEEP, MetricKind.RESP_RATE,
    MetricKind.SPO2, MetricKind.WEIGHT, MetricKind.STEPS,
)

// ---------------------------------------------------------------- Fitness

@Composable
private fun WeekStrip(state: UiState, onSelect: (LocalDate) -> Unit) {
    val end = state.today
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        (WEEK_DAYS - 1 downTo 0).forEach { back ->
            val date = end.minusDays(back.toLong())
            val selected = date == state.selected
            val day = state.days.firstOrNull { it.date == date }
            val strain = state.scores[date]?.strain?.value
            Column(
                Modifier.clip(RoundedCornerShape(16.dp))
                    .background(if (selected) Pal.Ink else Color.Transparent)
                    .clickable { onSelect(date) }
                    .padding(horizontal = 9.dp, vertical = 8.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(
                    date.dayOfWeek.getDisplayName(TextStyle.NARROW, Locale.getDefault()),
                    fontSize = 11.sp, color = if (selected) Color.White else Pal.Muted,
                )
                Text("${date.dayOfMonth}", fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = if (selected) Color.White else Pal.Ink)
                Spacer(Modifier.height(4.dp))
                Text(
                    when {
                        day != null && day.workouts.isNotEmpty() -> workoutEmoji(day.workouts.first().type)
                        strain != null -> "·"
                        else -> " "
                    },
                    fontSize = 13.sp, color = if (selected) Color.White else Pal.Muted,
                )
            }
        }
    }
}

private fun loadColor(status: LoadStatus): Color = when (status) {
    LoadStatus.CALIBRATING -> Pal.Muted
    LoadStatus.DETRAINING -> Pal.Sleep
    LoadStatus.MAINTAINING -> Pal.Energy
    LoadStatus.PRODUCTIVE -> Pal.Recovery
    LoadStatus.PEAKING -> Pal.Warn
    LoadStatus.OVERREACHING -> Pal.Bad
}

@Composable
fun FitnessScreen(
    state: UiState,
    onSelect: (LocalDate) -> Unit,
    onOpen: (ScoreKind) -> Unit,
    onWorkout: (LocalDate, Workout) -> Unit,
) {
    val scores = state.dayScores
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(Dim.Pad),
        verticalArrangement = Arrangement.spacedBy(Dim.Gap),
    ) {
        Text("Fitness", fontSize = 24.sp, fontWeight = FontWeight.Bold)
        PCard { WeekStrip(state, onSelect) }

        if (state.days.isEmpty()) {
            PCard { EmptyNote("Connect a source in Settings to see training load and workouts.") }
            return@Column
        }

        SectionTitle("Training load", dateLabel(state.selected, state.today))
        PCard(Modifier.testTag("card-load"), onClick = { onOpen(ScoreKind.STRAIN) }) {
            val load = scores?.cardioLoad
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Label("Cardio load, 7-day average")
                    Text(load?.acute?.roundToInt()?.toString() ?: "–", fontSize = 30.sp, fontWeight = FontWeight.Bold)
                    Label("28-day average ${load?.chronic?.roundToInt() ?: "–"}")
                }
                if (load != null) Pill(load.status.label, loadColor(load.status))
                Spacer(Modifier.width(8.dp))
                Chevron()
            }
            Spacer(Modifier.height(12.dp))
            val dates = (LOAD_TREND_DAYS - 1 downTo 0).map { state.selected.minusDays(it.toLong()) }
            BarChart(dates.map { state.scores[it]?.load?.toFloat() }, Pal.Strain, chartHeight = 70.dp)
            Spacer(Modifier.height(6.dp))
            EmptyNote(
                when (load?.status) {
                    null, LoadStatus.CALIBRATING -> "Pulse needs about 10 days of heart-rate data to judge your load."
                    LoadStatus.DETRAINING -> "This week is well below your usual. Fitness drifts down if it stays here."
                    LoadStatus.MAINTAINING -> "This week is slightly under your usual. Enough to hold fitness."
                    LoadStatus.PRODUCTIVE -> "This week is at or a little above your usual. This is where fitness builds."
                    LoadStatus.PEAKING -> "This week is clearly above your usual. Fine for a short block; plan recovery."
                    LoadStatus.OVERREACHING -> "This week is far above your usual. Ease off to avoid overtraining."
                },
            )
        }

        PCard(onClick = { onOpen(ScoreKind.STRAIN) }) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Ring(scores?.strain?.value, Pal.Strain, 64.dp, 7.dp) {
                    Text(scores?.strain?.value?.let { "$it" } ?: "–", fontSize = 16.sp, fontWeight = FontWeight.Bold)
                }
                Spacer(Modifier.width(14.dp))
                Column(Modifier.weight(1f)) {
                    Text("Strain: ${scores?.strain?.label ?: "no data"}", fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                    Label(scores?.strainTarget?.let { "Target ${it.first}–${it.last}% from today's recovery" } ?: "Target appears once recovery is known")
                }
                Chevron()
            }
        }

        SectionTitle("Workouts", "last $RECENT_WORKOUT_DAYS days")
        val cutoff = state.today.minusDays(RECENT_WORKOUT_DAYS.toLong())
        val recent = state.days.filter { !it.date.isBefore(cutoff) }.sortedByDescending { it.date }
        val any = recent.any { it.workouts.isNotEmpty() }
        if (!any) PCard { EmptyNote("No workouts recorded in this period.") }
        recent.forEach { d ->
            if (d.workouts.isNotEmpty()) {
                Label(dateLabel(d.date, state.today))
                d.workouts.forEach { w -> WorkoutRow(w) { onWorkout(d.date, w) } }
            }
        }
    }
}

// ---------------------------------------------------------------- Journal

@Composable
private fun AnswerButton(text: String, tag: String, active: Boolean, color: Color, onClick: () -> Unit) {
    Box(
        Modifier.size(38.dp).testTag(tag).clip(RoundedCornerShape(12.dp))
            .background(if (active) color else Pal.Bg).clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, fontSize = 15.sp, fontWeight = FontWeight.Bold, color = if (active) Color.White else Pal.Muted)
    }
}

private data class Insight(val habit: Habit, val yesAvg: Double, val noAvg: Double, val yesDays: Int, val noDays: Int)

/** Next-morning recovery after days with the habit, against days without it. */
private fun insights(state: UiState): List<Insight> = Habits.ALL.mapNotNull { habit ->
    val yes = ArrayList<Int>()
    val no = ArrayList<Int>()
    for ((dateStr, answers) in state.journal) {
        val answer = answers[habit.key] ?: continue
        val next = state.scores[LocalDate.parse(dateStr).plusDays(1)]?.recovery?.value ?: continue
        when (answer) {
            Answer.YES -> yes += next
            Answer.NO -> no += next
            Answer.NONE -> Unit
        }
    }
    if (yes.size < INSIGHT_MIN_EACH || no.size < INSIGHT_MIN_EACH) null
    else Insight(habit, yes.average(), no.average(), yes.size, no.size)
}

@Composable
fun JournalScreen(state: UiState, onSelect: (LocalDate) -> Unit, onAnswer: (LocalDate, String, Answer) -> Unit) {
    val answers = state.journal[state.selected.toString()] ?: emptyMap()
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(Dim.Pad),
        verticalArrangement = Arrangement.spacedBy(Dim.Gap),
    ) {
        Text("Journal", fontSize = 24.sp, fontWeight = FontWeight.Bold)
        DateHeader(state, onSelect)
        PCard {
            Label("What happened on this day? Tap ✓ or ✕. Tap again to clear.")
            Habits.ALL.forEach { habit ->
                val current = answers[habit.key] ?: Answer.NONE
                Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(habit.emoji, fontSize = 18.sp)
                    Spacer(Modifier.width(10.dp))
                    Text(habit.label, fontSize = 15.sp, modifier = Modifier.weight(1f))
                    AnswerButton("✕", "answer-${habit.key}-no", current == Answer.NO, Pal.Bad) {
                        onAnswer(state.selected, habit.key, if (current == Answer.NO) Answer.NONE else Answer.NO)
                    }
                    Spacer(Modifier.width(8.dp))
                    AnswerButton("✓", "answer-${habit.key}-yes", current == Answer.YES, Pal.Sleep) {
                        onAnswer(state.selected, habit.key, if (current == Answer.YES) Answer.NONE else Answer.YES)
                    }
                }
            }
        }

        SectionTitle("Insights")
        val found = insights(state)
        if (found.isEmpty()) {
            PCard {
                EmptyNote("Insights appear once a habit has at least $INSIGHT_MIN_EACH “yes” days and $INSIGHT_MIN_EACH “no” days with a recovery score the next morning.")
            }
        }
        found.sortedByDescending { kotlin.math.abs(it.yesAvg - it.noAvg) }.forEach { ins ->
            val diff = (ins.yesAvg - ins.noAvg).roundToInt()
            PCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(ins.habit.emoji, fontSize = 20.sp)
                    Spacer(Modifier.width(10.dp))
                    Column(Modifier.weight(1f)) {
                        Text(ins.habit.label, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                        Label("Next-day recovery ${ins.yesAvg.roundToInt()}% with (${ins.yesDays} days) · ${ins.noAvg.roundToInt()}% without (${ins.noDays} days)")
                    }
                    Pill(if (diff >= 0) "+$diff" else "$diff", if (diff >= 0) Pal.Recovery else Pal.Bad)
                }
            }
        }
        if (found.isNotEmpty()) EmptyNote("These are patterns in your own data, not proof of cause.")
    }
}

// ---------------------------------------------------------------- Biology

@Composable
private fun BiologyCard(kind: MetricKind, state: UiState, onClick: () -> Unit) {
    val dates = (BIOLOGY_TREND_DAYS - 1 downTo 0).map { state.today.minusDays(it.toLong()) }
    val series = dates.map { d -> state.days.firstOrNull { it.date == d }?.let(kind.pick) }
    val known = series.filterNotNull()
    val baseline = if (known.size >= BIOLOGY_MIN_SAMPLES) known.average() else null
    val recent = known.takeLast(WEEK_DAYS)
    val earlier = known.dropLast(WEEK_DAYS)
    val trend = if (recent.size >= BIOLOGY_MIN_SAMPLES && earlier.size >= BIOLOGY_MIN_SAMPLES) recent.average() - earlier.average() else null

    PCard(Modifier.testTag("bio-${kind.title}"), onClick = onClick) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Label("${kind.title} · 30-day average")
                Text(kind.text(baseline), fontSize = 24.sp, fontWeight = FontWeight.Bold)
                Label(known.lastOrNull()?.let { "Latest ${kind.text(it)}" } ?: "No data in the last 30 days")
            }
            if (trend != null && baseline != null) {
                val threshold = baseline * BIOLOGY_TREND_SHARE
                val (word, good) = when {
                    trend > threshold -> "Increasing" to (kind.higherIsBetter == true)
                    trend < -threshold -> "Decreasing" to (kind.higherIsBetter == false)
                    else -> "Stable" to true
                }
                Pill(word, if (kind.higherIsBetter == null) Pal.Muted else if (good) Pal.Recovery else Pal.Warn)
            }
            Spacer(Modifier.width(8.dp))
            Chevron()
        }
        Spacer(Modifier.height(10.dp))
        LineChart(series.map { it?.toFloat() }, kind.color)
    }
}

@Composable
fun BiologyScreen(state: UiState, onMetric: (MetricKind) -> Unit) {
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(Dim.Pad),
        verticalArrangement = Arrangement.spacedBy(Dim.Gap),
    ) {
        Text("Biology", fontSize = 24.sp, fontWeight = FontWeight.Bold)
        EmptyNote("Slow-moving markers over the last 30 days. Recovery compares each morning against these baselines. Tap a card for its history.")
        if (state.days.isEmpty()) {
            PCard { EmptyNote("Connect a source in Settings to see your baselines.") }
            return@Column
        }
        BIOLOGY_METRICS.forEach { kind -> BiologyCard(kind, state) { onMetric(kind) } }
        val sleepAvg = state.days.takeLast(WEEK_DAYS).mapNotNull { it.sleep?.asleepMin }
        if (sleepAvg.isNotEmpty()) {
            PCard {
                Label("Average sleep, last 7 nights")
                Text(ScoreEngine.fmtDuration(sleepAvg.average().roundToInt()), fontSize = 22.sp, fontWeight = FontWeight.SemiBold)
            }
        }
        Box(Modifier.size(1.dp).clip(CircleShape))
    }
}
