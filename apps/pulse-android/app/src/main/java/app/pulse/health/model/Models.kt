package app.pulse.health.model

import java.time.LocalDate

/** Where a piece of data came from. */
object Source {
    const val HEALTH_CONNECT = "health_connect"
    const val APPLE_HEALTH = "apple_health"
    const val DEMO = "demo"
}

/** Heart-rate histogram layout: minutes spent in 5-bpm bins starting at 30 bpm. */
object HrHist {
    const val START_BPM = 30
    const val STEP_BPM = 5
    const val BINS = 40

    fun binOf(bpm: Int): Int = ((bpm - START_BPM) / STEP_BPM).coerceIn(0, BINS - 1)
    fun bpmOf(bin: Int): Int = START_BPM + bin * STEP_BPM + STEP_BPM / 2
}

const val MINUTES_PER_DAY = 1440
const val HOURS_PER_DAY = 24

/** One night of sleep. Times are local wall-clock minutes since the epoch day 0. */
data class SleepSummary(
    val startMin: Long,
    val endMin: Long,
    val inBedMin: Int,
    val asleepMin: Int,
    val deepMin: Int,
    val remMin: Int,
    val lightMin: Int,
    val awakeMin: Int,
    val interruptions: Int,
)

data class Workout(
    val type: String,
    val startMin: Long,
    val durationMin: Int,
    val kcal: Double? = null,
    val avgHr: Int? = null,
    val source: String = "",
)

/** Everything Pulse knows about one calendar day, already reduced to small numbers. */
data class DaySummary(
    val date: LocalDate,
    val steps: Long? = null,
    val activeKcal: Double? = null,
    val totalKcal: Double? = null,
    val distanceM: Double? = null,
    val restingHr: Double? = null,
    val hrv: Double? = null,
    val respRate: Double? = null,
    val spo2: Double? = null,
    val weightKg: Double? = null,
    val sleep: SleepSummary? = null,
    /** Minutes per heart-rate bin, see [HrHist]. */
    val hrHist: List<Int>? = null,
    /** Average bpm per hour of day; 0 means no data for that hour. */
    val hourlyHr: List<Int>? = null,
    val workouts: List<Workout> = emptyList(),
    val sources: Set<String> = emptySet(),
) {
    val hasAnyData: Boolean
        get() = steps != null || restingHr != null || hrv != null || sleep != null ||
            hrHist != null || workouts.isNotEmpty() || activeKcal != null
}

data class Profile(
    val age: Int = DEFAULT_AGE,
    val sleepGoalMin: Int = DEFAULT_SLEEP_GOAL_MIN,
    val maxHrOverride: Int? = null,
) {
    val maxHr: Int get() = maxHrOverride ?: (MAX_HR_AGE_BASE - age)

    companion object {
        const val DEFAULT_AGE = 30
        const val DEFAULT_SLEEP_GOAL_MIN = 480
        const val MAX_HR_AGE_BASE = 220
    }
}

/** Journal answer for one habit on one day. */
enum class Answer { NONE, NO, YES }

data class Habit(val key: String, val label: String, val emoji: String)

object Habits {
    val ALL = listOf(
        Habit("caffeine_late", "Caffeine after 2 PM", "☕"),
        Habit("alcohol", "Alcohol", "🍷"),
        Habit("late_meal", "Late meal", "🍽"),
        Habit("screen_in_bed", "Screen in bed", "📱"),
        Habit("sunlight", "Morning sunlight", "🌤"),
        Habit("hydrated", "Well hydrated", "💧"),
        Habit("stretch", "Stretching or mobility", "🧘"),
        Habit("stress_day", "Stressful day", "⚡"),
        Habit("nap", "Nap", "😴"),
        Habit("sick", "Feeling unwell", "🤒"),
    )
}

/** Merge several sources into one list of days. Earlier lists win field by field. */
fun mergeDays(vararg sourcesInPriority: List<DaySummary>): List<DaySummary> {
    val byDate = sortedMapOf<LocalDate, DaySummary>()
    for (list in sourcesInPriority) {
        for (d in list) {
            val cur = byDate[d.date]
            byDate[d.date] = if (cur == null) d else cur.fillFrom(d)
        }
    }
    return byDate.values.toList()
}

private fun DaySummary.fillFrom(o: DaySummary): DaySummary = copy(
    steps = steps ?: o.steps,
    activeKcal = activeKcal ?: o.activeKcal,
    totalKcal = totalKcal ?: o.totalKcal,
    distanceM = distanceM ?: o.distanceM,
    restingHr = restingHr ?: o.restingHr,
    hrv = hrv ?: o.hrv,
    respRate = respRate ?: o.respRate,
    spo2 = spo2 ?: o.spo2,
    weightKg = weightKg ?: o.weightKg,
    sleep = sleep ?: o.sleep,
    hrHist = hrHist ?: o.hrHist,
    hourlyHr = hourlyHr ?: o.hourlyHr,
    workouts = if (workouts.isNotEmpty()) workouts else o.workouts,
    sources = sources + o.sources,
)
