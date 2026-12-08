package app.pulse.health.data

import app.pulse.health.model.DaySummary
import app.pulse.health.model.HOURS_PER_DAY
import app.pulse.health.model.HrHist
import app.pulse.health.model.MINUTES_PER_DAY
import app.pulse.health.model.SleepSummary
import app.pulse.health.model.Source
import app.pulse.health.model.Workout
import java.time.LocalDate
import kotlin.random.Random

/** Clearly labelled sample data so the app can be explored before a source is connected. */
object DemoData {
    private const val DAYS = 35
    private const val SEED = 7

    fun generate(today: LocalDate): List<DaySummary> {
        val rnd = Random(SEED)
        return (DAYS - 1 downTo 0).map { back ->
            val date = today.minusDays(back.toLong())
            val dayStart = date.toEpochDay() * MINUTES_PER_DAY
            val trained = rnd.nextInt(100) < 55
            val asleep = 360 + rnd.nextInt(130)
            val awake = 10 + rnd.nextInt(45)
            val deep = (asleep * (0.12 + rnd.nextDouble() * 0.08)).toInt()
            val rem = (asleep * (0.18 + rnd.nextDouble() * 0.08)).toInt()
            val wake = 6 * 60 + 20 + rnd.nextInt(70)
            val sleep = SleepSummary(
                startMin = dayStart + wake - asleep - awake,
                endMin = dayStart + wake,
                inBedMin = asleep + awake,
                asleepMin = asleep,
                deepMin = deep,
                remMin = rem,
                lightMin = asleep - deep - rem,
                awakeMin = awake,
                interruptions = 1 + rnd.nextInt(5),
            )
            val resting = 54.0 + rnd.nextInt(8)
            val hist = IntArray(HrHist.BINS)
            hist[HrHist.binOf(resting.toInt())] += asleep
            hist[HrHist.binOf(72)] += 520
            hist[HrHist.binOf(88)] += 200
            hist[HrHist.binOf(104)] += 60 + rnd.nextInt(60)
            val workouts = ArrayList<Workout>()
            if (trained) {
                val minutes = 30 + rnd.nextInt(40)
                hist[HrHist.binOf(128)] += minutes / 3
                hist[HrHist.binOf(148)] += minutes / 3
                hist[HrHist.binOf(166)] += minutes / 4
                hist[HrHist.binOf(180)] += rnd.nextInt(6)
                val type = listOf("Run", "Strength", "Ride", "HIIT")[rnd.nextInt(4)]
                workouts += Workout(type, dayStart + 17 * 60 + rnd.nextInt(90), minutes, 250.0 + rnd.nextInt(350), 138 + rnd.nextInt(20), Source.DEMO)
            }
            val hourly = (0 until HOURS_PER_DAY).map { h ->
                when {
                    h < wake / 60 -> resting.toInt() + rnd.nextInt(5)
                    trained && h == 17 -> 135 + rnd.nextInt(15)
                    else -> 68 + rnd.nextInt(26)
                }
            }
            DaySummary(
                date = date,
                steps = 5200L + rnd.nextInt(8000),
                activeKcal = 380.0 + rnd.nextInt(500),
                totalKcal = 2250.0 + rnd.nextInt(700),
                distanceM = 3800.0 + rnd.nextInt(6000),
                restingHr = resting,
                hrv = 44.0 + rnd.nextInt(26),
                respRate = 13.5 + rnd.nextDouble() * 2.5,
                spo2 = 95.0 + rnd.nextDouble() * 3.5,
                weightKg = 78.5 - back * 0.03 + rnd.nextDouble() * 0.6,
                sleep = sleep,
                hrHist = hist.toList(),
                hourlyHr = hourly,
                workouts = workouts,
                sources = setOf(Source.DEMO),
            )
        }
    }
}
