package app.pulse.health.score

import app.pulse.health.model.DaySummary
import app.pulse.health.model.HOURS_PER_DAY
import app.pulse.health.model.HrHist
import app.pulse.health.model.MINUTES_PER_DAY
import app.pulse.health.model.Profile
import java.time.LocalDate
import kotlin.math.exp
import kotlin.math.roundToInt

/** One input to a score, shown in the "Why this score" list. */
data class Contributor(
    val label: String,
    val value: String,
    val baseline: String,
    /** 0..1, how good this input was. */
    val quality: Double,
    /** Share of the score this input carries, 0..1. */
    val weight: Double,
)

data class Score(
    val value: Int?,
    val label: String,
    val contributors: List<Contributor> = emptyList(),
    val missing: List<String> = emptyList(),
)

enum class LoadStatus(val label: String) {
    CALIBRATING("Calibrating"),
    DETRAINING("Detraining"),
    MAINTAINING("Maintaining"),
    PRODUCTIVE("Productive"),
    PEAKING("Peaking"),
    OVERREACHING("Overreaching"),
}

data class CardioLoad(val acute: Double, val chronic: Double, val status: LoadStatus)

data class DayScores(
    val date: LocalDate,
    val strain: Score,
    val recovery: Score,
    val sleep: Score,
    val strainTarget: IntRange?,
    val load: Double?,
    val zoneMinutes: List<Int>?,
    val sleepNeedMin: Int,
    val stressHourly: List<Int?>,
    val stressNow: Int?,
    val energyHourly: List<Int?>,
    val energyNow: Int?,
    val cardioLoad: CardioLoad,
    val summaryTitle: String,
    val summary: String,
    val plan: List<String>,
)

data class Baselines(
    val hrv: Double?,
    val restingHr: Double?,
    val asleepMin: Double?,
    val respRate: Double?,
)

/**
 * Pulse's own scoring. Every score is 0..100 and is computed from the user's data against
 * their own rolling baseline. All weights and thresholds are named constants so they can be
 * read and tuned in one place.
 */
object ScoreEngine {
    // Heart-rate zones as a fraction of max heart rate.
    private val ZONE_UPPER_BOUNDS = doubleArrayOf(0.5, 0.6, 0.7, 0.8, 0.9)
    const val ZONE_COUNT = 6

    // Strain: load points per minute in each zone, then a saturating curve to 0..100.
    private val ZONE_LOAD_WEIGHTS = doubleArrayOf(0.0, 0.35, 1.2, 2.5, 4.5, 7.0)
    private const val STRAIN_SCALE = 160.0

    // Baselines.
    private const val BASELINE_WINDOW_DAYS = 30
    private const val BASELINE_MIN_SAMPLES = 3

    // Sleep score weights.
    private const val SLEEP_W_DURATION = 0.50
    private const val SLEEP_W_EFFICIENCY = 0.15
    private const val SLEEP_W_STAGES = 0.20
    private const val SLEEP_W_CONTINUITY = 0.15
    private const val EFFICIENCY_FLOOR = 0.75
    private const val EFFICIENCY_SPAN = 0.20
    private const val RESTORATIVE_SHARE_TARGET = 0.40
    private const val AWAKE_MIN_FOR_ZERO = 60.0
    private const val INTERRUPTION_PENALTY = 0.03
    private const val DEBT_WINDOW_DAYS = 7
    private const val DEBT_PAYBACK_SHARE = 0.25
    private const val DEBT_MAX_EXTRA_MIN = 60

    // Recovery score weights.
    private const val REC_W_HRV = 0.40
    private const val REC_W_RHR = 0.25
    private const val REC_W_SLEEP = 0.25
    private const val REC_W_PRIOR_STRAIN = 0.10
    private const val AT_BASELINE_QUALITY = 0.60
    private const val HRV_SENSITIVITY = 1.6
    private const val RHR_SENSITIVITY = 5.0
    private const val PRIOR_STRAIN_WEIGHT = 0.7

    const val RECOVERY_HIGH = 67
    const val RECOVERY_LOW = 34

    // Stress: heart rate above resting, as a share of this fraction of heart-rate reserve.
    private const val STRESS_RESERVE_SHARE = 0.35

    // Energy bank.
    private const val ENERGY_BASE_DRAIN_PER_HOUR = 1.5
    private const val ENERGY_STRESS_DRAIN_PER_HOUR = 4.5
    private const val DEFAULT_WAKE_HOUR = 7

    // Cardio load.
    private const val ACUTE_DAYS = 7
    private const val CHRONIC_DAYS = 28
    private const val CHRONIC_MIN_DAYS = 10

    fun zoneOf(bpm: Int, maxHr: Int): Int {
        val share = bpm.toDouble() / maxHr
        val idx = ZONE_UPPER_BOUNDS.indexOfFirst { share < it }
        return if (idx < 0) ZONE_COUNT - 1 else idx
    }

    fun zoneMinutes(hist: List<Int>?, maxHr: Int): List<Int>? {
        hist ?: return null
        val zones = IntArray(ZONE_COUNT)
        hist.forEachIndexed { bin, minutes -> zones[zoneOf(HrHist.bpmOf(bin), maxHr)] += minutes }
        return zones.toList()
    }

    fun loadOf(zones: List<Int>?): Double? =
        zones?.let { z -> z.indices.sumOf { z[it] * ZONE_LOAD_WEIGHTS[it] } }

    fun strainFromLoad(load: Double): Int =
        (100 * (1 - exp(-load / STRAIN_SCALE))).roundToInt().coerceIn(0, 100)

    fun targetFor(recovery: Int?): IntRange? = when {
        recovery == null -> null
        recovery >= RECOVERY_HIGH -> 55..75
        recovery >= RECOVERY_LOW -> 35..55
        else -> 15..35
    }

    private fun clamp01(v: Double) = v.coerceIn(0.0, 1.0)

    private fun mean(values: List<Double>): Double? =
        if (values.size >= BASELINE_MIN_SAMPLES) values.average() else null

    fun baselines(prior: List<DaySummary>): Baselines {
        val window = prior.takeLast(BASELINE_WINDOW_DAYS)
        return Baselines(
            hrv = mean(window.mapNotNull { it.hrv }),
            restingHr = mean(window.mapNotNull { it.restingHr }),
            asleepMin = mean(window.mapNotNull { it.sleep?.asleepMin?.toDouble() }),
            respRate = mean(window.mapNotNull { it.respRate }),
        )
    }

    fun sleepNeed(prior: List<DaySummary>, profile: Profile): Int {
        val recent = prior.takeLast(DEBT_WINDOW_DAYS).mapNotNull { it.sleep?.asleepMin }
        if (recent.isEmpty()) return profile.sleepGoalMin
        val avgShortfall = recent.map { (profile.sleepGoalMin - it).coerceAtLeast(0) }.average()
        val extra = (avgShortfall * DEBT_PAYBACK_SHARE * DEBT_WINDOW_DAYS / 2).roundToInt()
        return profile.sleepGoalMin + extra.coerceAtMost(DEBT_MAX_EXTRA_MIN)
    }

    fun sleepScore(day: DaySummary, needMin: Int): Score {
        val s = day.sleep ?: return Score(null, "No sleep data", missing = listOf("Sleep session"))
        if (s.asleepMin <= 0) return Score(null, "No sleep data", missing = listOf("Sleep session"))
        val parts = ArrayList<Contributor>()

        val duration = clamp01(s.asleepMin.toDouble() / needMin)
        parts += Contributor("Time asleep", fmtDuration(s.asleepMin), "need ${fmtDuration(needMin)}", duration, SLEEP_W_DURATION)

        if (s.inBedMin > 0) {
            val eff = s.asleepMin.toDouble() / s.inBedMin
            parts += Contributor(
                "Efficiency", "${(eff * 100).roundToInt()}%", "target 95%",
                clamp01((eff - EFFICIENCY_FLOOR) / EFFICIENCY_SPAN), SLEEP_W_EFFICIENCY,
            )
        }
        val restorative = s.deepMin + s.remMin
        if (restorative > 0) {
            val share = restorative.toDouble() / s.asleepMin
            parts += Contributor(
                "Deep + REM", fmtDuration(restorative), "target ${(RESTORATIVE_SHARE_TARGET * 100).roundToInt()}% of sleep",
                clamp01(share / RESTORATIVE_SHARE_TARGET), SLEEP_W_STAGES,
            )
        }
        val continuity = clamp01(1 - s.awakeMin / AWAKE_MIN_FOR_ZERO - s.interruptions * INTERRUPTION_PENALTY)
        parts += Contributor("Continuity", "${s.awakeMin}m awake", "${s.interruptions} wake-ups", continuity, SLEEP_W_CONTINUITY)

        val value = weighted(parts)
        val label = when {
            value >= 85 -> "Excellent"
            value >= 70 -> "Good"
            value >= 50 -> "Fair"
            else -> "Poor"
        }
        val missing = buildList {
            if (restorative == 0) add("Sleep stages")
        }
        return Score(value, label, parts, missing)
    }

    fun recoveryScore(day: DaySummary, base: Baselines, sleep: Score, priorStrain: Int?): Score {
        val parts = ArrayList<Contributor>()
        val missing = ArrayList<String>()

        val hrv = day.hrv
        if (hrv != null && base.hrv != null) {
            val q = clamp01(AT_BASELINE_QUALITY + (hrv / base.hrv - 1) * HRV_SENSITIVITY)
            parts += Contributor("HRV", "${hrv.roundToInt()} ms", "baseline ${base.hrv.roundToInt()} ms", q, REC_W_HRV)
        } else missing += if (hrv == null) "HRV" else "HRV baseline (needs 3 days)"

        val rhr = day.restingHr
        if (rhr != null && base.restingHr != null) {
            val q = clamp01(AT_BASELINE_QUALITY - (rhr / base.restingHr - 1) * RHR_SENSITIVITY)
            parts += Contributor("Resting HR", "${rhr.roundToInt()} bpm", "baseline ${base.restingHr.roundToInt()} bpm", q, REC_W_RHR)
        } else missing += if (rhr == null) "Resting heart rate" else "Resting HR baseline (needs 3 days)"

        if (sleep.value != null) {
            parts += Contributor("Sleep", "${sleep.value}%", sleep.label, sleep.value / 100.0, REC_W_SLEEP)
        } else missing += "Sleep"

        if (priorStrain != null) {
            val q = clamp01(1 - priorStrain / 100.0 * PRIOR_STRAIN_WEIGHT)
            parts += Contributor("Yesterday's strain", "$priorStrain%", "lower is easier to recover from", q, REC_W_PRIOR_STRAIN)
        }

        val hasCore = parts.any { it.label == "HRV" || it.label == "Resting HR" || it.label == "Sleep" }
        if (!hasCore) return Score(null, "Not enough data", missing = missing)
        val value = weighted(parts)
        val label = when {
            value >= RECOVERY_HIGH -> "Excellent"
            value >= RECOVERY_LOW -> "Fair"
            else -> "Low"
        }
        return Score(value, label, parts, missing)
    }

    fun strainScore(zones: List<Int>?, target: IntRange?): Score {
        zones ?: return Score(null, "No heart-rate data", missing = listOf("Heart rate"))
        val load = loadOf(zones) ?: 0.0
        val value = strainFromLoad(load)
        val names = listOf("Rest", "Zone 1", "Zone 2", "Zone 3", "Zone 4", "Zone 5")
        val parts = (1 until ZONE_COUNT).filter { zones[it] > 0 }.map { z ->
            val points = zones[z] * ZONE_LOAD_WEIGHTS[z]
            Contributor(names[z], "${zones[z]} min", "${points.roundToInt()} load points", 1.0, if (load > 0) points / load else 0.0)
        }
        val label = when {
            target == null -> "Strain"
            value < target.first -> "Below target"
            value > target.last -> "Above target"
            else -> "Within target"
        }
        return Score(value, label, parts)
    }

    private fun weighted(parts: List<Contributor>): Int {
        val total = parts.sumOf { it.weight }
        if (total <= 0) return 0
        return (100 * parts.sumOf { it.quality * it.weight } / total).roundToInt().coerceIn(0, 100)
    }

    fun stressHourly(day: DaySummary, restingBase: Double?, maxHr: Int): List<Int?> {
        val hourly = day.hourlyHr ?: return List(HOURS_PER_DAY) { null }
        val rest = restingBase ?: day.restingHr ?: return List(HOURS_PER_DAY) { null }
        val span = (maxHr - rest) * STRESS_RESERVE_SHARE
        if (span <= 0) return List(HOURS_PER_DAY) { null }
        return hourly.map { bpm -> if (bpm <= 0) null else (clamp01((bpm - rest) / span) * 100).roundToInt() }
    }

    fun energyHourly(stress: List<Int?>, sleep: Score, recovery: Score, wakeHour: Int, lastHour: Int): List<Int?> {
        val start = when {
            sleep.value != null && recovery.value != null -> (sleep.value + recovery.value) / 2.0
            sleep.value != null -> sleep.value.toDouble()
            recovery.value != null -> recovery.value.toDouble()
            else -> return List(HOURS_PER_DAY) { null }
        }
        val out = ArrayList<Int?>(HOURS_PER_DAY)
        var level = start
        for (h in 0 until HOURS_PER_DAY) {
            when {
                h > lastHour -> out += null
                h <= wakeHour -> out += start.roundToInt()
                else -> {
                    val s = stress.getOrNull(h) ?: 20
                    level -= ENERGY_BASE_DRAIN_PER_HOUR + s / 100.0 * ENERGY_STRESS_DRAIN_PER_HOUR
                    out += level.roundToInt().coerceIn(0, 100)
                }
            }
        }
        return out
    }

    fun cardioLoad(loadsOldestFirst: List<Double?>): CardioLoad {
        val known = loadsOldestFirst.takeLast(CHRONIC_DAYS)
        val acuteVals = known.takeLast(ACUTE_DAYS).filterNotNull()
        val chronicVals = known.filterNotNull()
        val acute = if (acuteVals.isEmpty()) 0.0 else acuteVals.average()
        val chronic = if (chronicVals.isEmpty()) 0.0 else chronicVals.average()
        if (chronicVals.size < CHRONIC_MIN_DAYS || chronic <= 0) return CardioLoad(acute, chronic, LoadStatus.CALIBRATING)
        val ratio = acute / chronic
        val status = when {
            ratio < 0.8 -> LoadStatus.DETRAINING
            ratio < 1.0 -> LoadStatus.MAINTAINING
            ratio < 1.3 -> LoadStatus.PRODUCTIVE
            ratio < 1.5 -> LoadStatus.PEAKING
            else -> LoadStatus.OVERREACHING
        }
        return CardioLoad(acute, chronic, status)
    }

    /**
     * Scores for every day in [days]. [currentHour] limits the energy curve for [today].
     */
    fun compute(days: List<DaySummary>, profile: Profile, today: LocalDate, currentHour: Int): Map<LocalDate, DayScores> {
        val sorted = days.sortedBy { it.date }
        val out = LinkedHashMap<LocalDate, DayScores>()
        val loads = ArrayList<Double?>()
        var priorStrain: Int? = null
        val maxHr = profile.maxHr

        sorted.forEachIndexed { i, day ->
            val prior = sorted.subList(0, i)
            val base = baselines(prior)
            val need = sleepNeed(prior, profile)
            val sleep = sleepScore(day, need)
            val recovery = recoveryScore(day, base, sleep, priorStrain)
            val target = targetFor(recovery.value)
            val zones = zoneMinutes(day.hrHist, maxHr)
            val strain = strainScore(zones, target)
            val load = loadOf(zones)
            loads += load
            val cardio = cardioLoad(loads)

            val stress = stressHourly(day, base.restingHr, maxHr)
            val lastHour = if (day.date == today) currentHour else HOURS_PER_DAY - 1
            val wakeHour = day.sleep?.let { ((it.endMin % MINUTES_PER_DAY) / 60).toInt() } ?: DEFAULT_WAKE_HOUR
            val energy = energyHourly(stress, sleep, recovery, wakeHour, lastHour)
            val stressNow = stress.take(lastHour + 1).lastOrNull { it != null }
            val energyNow = energy.lastOrNull { it != null }

            val (title, text) = summarize(day, sleep, recovery, strain, target, base)
            val plan = planFor(day, sleep, recovery, strain, target, need, cardio)

            out[day.date] = DayScores(
                date = day.date, strain = strain, recovery = recovery, sleep = sleep,
                strainTarget = target, load = load, zoneMinutes = zones, sleepNeedMin = need,
                stressHourly = stress, stressNow = stressNow, energyHourly = energy, energyNow = energyNow,
                cardioLoad = cardio, summaryTitle = title, summary = text, plan = plan,
            )
            priorStrain = strain.value
        }
        return out
    }

    private fun summarize(
        day: DaySummary, sleep: Score, recovery: Score, strain: Score, target: IntRange?, base: Baselines,
    ): Pair<String, String> {
        if (recovery.value == null && sleep.value == null && strain.value == null) {
            return "Waiting for data" to "Connect a source or wear your device today and tonight. Scores appear once heart rate and sleep arrive."
        }
        val bits = ArrayList<String>()
        sleep.value?.let { bits += "Sleep was ${sleep.label.lowercase()} at $it%" }
        recovery.value?.let { bits += "recovery is $it%" }
        val rhr = day.restingHr
        if (rhr != null && base.restingHr != null) {
            val diff = rhr - base.restingHr
            val dir = if (diff > 1) "above" else if (diff < -1) "below" else "at"
            bits += "resting HR ${rhr.roundToInt()} bpm is $dir your baseline of ${base.restingHr.roundToInt()}"
        }
        if (strain.value != null && target != null) {
            bits += "strain ${strain.value}% against a target of ${target.first}–${target.last}%"
        } else strain.value?.let { bits += "strain is $it%" }

        val title = when {
            recovery.value == null -> "Building your baseline"
            recovery.value >= RECOVERY_HIGH -> "Ready to push"
            recovery.value >= RECOVERY_LOW -> "Steady day"
            else -> "Take it easy"
        }
        val text = bits.joinToString(", ").replaceFirstChar { it.uppercase() } + "."
        return title to text
    }

    private fun planFor(
        day: DaySummary, sleep: Score, recovery: Score, strain: Score, target: IntRange?, needMin: Int, cardio: CardioLoad,
    ): List<String> {
        val plan = ArrayList<String>()
        val rec = recovery.value
        when {
            rec == null -> plan += "Wear your device overnight so Pulse can learn your baseline."
            rec >= RECOVERY_HIGH -> plan += "Good day for a hard session: 40–60 min with 15–20 min in zones 4–5."
            rec >= RECOVERY_LOW -> plan += "Keep it moderate: 30–45 min in zone 2–3, or a steady strength session."
            else -> plan += "Make it a recovery day: an easy 20–30 min walk and some mobility work."
        }
        if (strain.value != null && target != null) {
            when {
                strain.value < target.first -> plan += "You're ${target.first - strain.value} points under today's strain target of ${target.first}–${target.last}%."
                strain.value > target.last -> plan += "You've passed today's strain target. Wind down and refuel."
                else -> plan += "You're inside today's strain target. Anything more is optional."
            }
        }
        if (cardio.status == LoadStatus.OVERREACHING) plan += "Your 7-day load is well above your 28-day average. Plan an easier day soon."
        if (cardio.status == LoadStatus.DETRAINING) plan += "Your 7-day load has dropped below your usual. Add one extra session this week."

        val s = day.sleep
        if (s != null) {
            val wake = s.endMin % MINUTES_PER_DAY
            val bedtime = ((wake - needMin - 15) % MINUTES_PER_DAY + MINUTES_PER_DAY) % MINUTES_PER_DAY
            plan += "Tonight you need about ${fmtDuration(needMin)}. For the same wake-up time, be in bed by ${fmtClock(bedtime)}."
        } else {
            plan += "Aim for ${fmtDuration(needMin)} of sleep tonight."
        }
        if (sleep.value != null && sleep.value < 60) plan += "Sleep was short or broken. Skip caffeine after 2 PM and dim screens an hour before bed."
        return plan
    }

    fun fmtDuration(min: Int): String {
        val h = min / 60
        val m = min % 60
        return if (h > 0) "${h}h ${m}m" else "${m}m"
    }

    fun fmtClock(minuteOfDay: Long): String {
        val h24 = (minuteOfDay / 60).toInt()
        val m = (minuteOfDay % 60).toInt()
        val suffix = if (h24 < 12) "AM" else "PM"
        val h12 = if (h24 % 12 == 0) 12 else h24 % 12
        return "$h12:${m.toString().padStart(2, '0')} $suffix"
    }
}
