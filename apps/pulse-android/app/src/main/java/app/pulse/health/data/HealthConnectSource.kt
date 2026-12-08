package app.pulse.health.data

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.aggregate.AggregateMetric
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.HeartRateVariabilityRmssdRecord
import androidx.health.connect.client.records.OxygenSaturationRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.records.RespiratoryRateRecord
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.TotalCaloriesBurnedRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.request.AggregateGroupByPeriodRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import app.pulse.health.model.DaySummary
import app.pulse.health.model.MINUTES_PER_DAY
import app.pulse.health.model.SleepSummary
import app.pulse.health.model.Source
import app.pulse.health.model.Workout
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.Period
import java.time.ZoneId
import kotlin.reflect.KClass

enum class HcStatus { AVAILABLE, NEEDS_UPDATE, UNAVAILABLE }

/**
 * Reads the last [HISTORY_DAYS] days from Health Connect and reduces them to [DaySummary]s.
 * Fitbit, Pixel Watch, Samsung Health, Garmin and others write into Health Connect, so one
 * integration covers them all. Read-only.
 */
class HealthConnectSource(private val context: Context) {
    private val zone: ZoneId get() = ZoneId.systemDefault()

    fun status(): HcStatus = when (HealthConnectClient.getSdkStatus(context, PROVIDER_PACKAGE)) {
        HealthConnectClient.SDK_AVAILABLE -> HcStatus.AVAILABLE
        HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> HcStatus.NEEDS_UPDATE
        else -> HcStatus.UNAVAILABLE
    }

    private fun client(): HealthConnectClient = HealthConnectClient.getOrCreate(context)

    suspend fun grantedPermissions(): Set<String> = try {
        client().permissionController.getGrantedPermissions()
    } catch (e: Exception) {
        emptySet()
    }

    private suspend fun <T : Record> readAll(type: KClass<T>, start: Instant, end: Instant): List<T> {
        val out = ArrayList<T>()
        try {
            var token: String? = null
            do {
                val resp = client().readRecords(
                    ReadRecordsRequest(
                        recordType = type,
                        timeRangeFilter = TimeRangeFilter.between(start, end),
                        pageSize = PAGE_SIZE,
                        pageToken = token,
                    ),
                )
                out.addAll(resp.records)
                token = resp.pageToken
            } while (token != null)
        } catch (e: Exception) {
            // Permission for this type not granted, or the provider failed: treat as no data.
        }
        return out
    }

    private suspend fun <T : Any> dailyTotals(
        metric: AggregateMetric<T>, from: LocalDate, toExclusive: LocalDate, convert: (T) -> Double,
    ): Map<LocalDate, Double> {
        val out = HashMap<LocalDate, Double>()
        try {
            val groups = client().aggregateGroupByPeriod(
                AggregateGroupByPeriodRequest(
                    metrics = setOf(metric),
                    timeRangeFilter = TimeRangeFilter.between(from.atStartOfDay(), toExclusive.atStartOfDay()),
                    timeRangeSlicer = Period.ofDays(1),
                ),
            )
            for (g in groups) {
                val v = g.result[metric] ?: continue
                out[g.startTime.toLocalDate()] = convert(v)
            }
        } catch (e: Exception) {
            // Not permitted or not supported: no totals for this metric.
        }
        return out
    }

    private fun localMinutes(i: Instant): Long {
        val ldt = LocalDateTime.ofInstant(i, zone)
        return ldt.toLocalDate().toEpochDay() * MINUTES_PER_DAY + ldt.hour * HeartRateDay.MINUTES_PER_HOUR + ldt.minute
    }

    private fun dateOf(i: Instant): LocalDate = LocalDateTime.ofInstant(i, zone).toLocalDate()

    private fun <T> lastPerDay(items: List<T>, time: (T) -> Instant, value: (T) -> Double): Map<LocalDate, Double> {
        val out = HashMap<LocalDate, Double>()
        for (item in items.sortedBy(time)) out[dateOf(time(item))] = value(item)
        return out
    }

    private fun <T> meanPerDay(items: List<T>, time: (T) -> Instant, value: (T) -> Double): Map<LocalDate, Double> =
        items.groupBy { dateOf(time(it)) }.mapValues { (_, v) -> v.map(value).average() }

    private fun sleepFor(sessions: List<SleepSessionRecord>): Map<LocalDate, SleepSummary> {
        val out = HashMap<LocalDate, SleepSummary>()
        for ((date, list) in sessions.groupBy { dateOf(it.endTime) }) {
            val main = list.maxByOrNull { java.time.Duration.between(it.startTime, it.endTime).toMinutes() } ?: continue
            val inBed = java.time.Duration.between(main.startTime, main.endTime).toMinutes().toInt()
            if (inBed < MIN_SLEEP_SESSION_MIN) continue
            var deep = 0
            var rem = 0
            var light = 0
            var awake = 0
            var interruptions = 0
            for (st in main.stages) {
                val minutes = java.time.Duration.between(st.startTime, st.endTime).toMinutes().toInt()
                when (st.stage) {
                    SleepSessionRecord.STAGE_TYPE_DEEP -> deep += minutes
                    SleepSessionRecord.STAGE_TYPE_REM -> rem += minutes
                    SleepSessionRecord.STAGE_TYPE_LIGHT, SleepSessionRecord.STAGE_TYPE_SLEEPING -> light += minutes
                    SleepSessionRecord.STAGE_TYPE_AWAKE, SleepSessionRecord.STAGE_TYPE_AWAKE_IN_BED,
                    SleepSessionRecord.STAGE_TYPE_OUT_OF_BED -> {
                        awake += minutes
                        interruptions++
                    }
                }
            }
            val staged = deep + rem + light
            val asleep = if (staged > 0) staged else inBed
            out[date] = SleepSummary(
                startMin = localMinutes(main.startTime),
                endMin = localMinutes(main.endTime),
                inBedMin = inBed,
                asleepMin = asleep,
                deepMin = deep,
                remMin = rem,
                lightMin = if (staged > 0) light else asleep,
                awakeMin = awake,
                interruptions = interruptions,
            )
        }
        return out
    }

    private fun exerciseName(r: ExerciseSessionRecord): String {
        r.title?.takeIf { it.isNotBlank() }?.let { return it }
        return when (r.exerciseType) {
            ExerciseSessionRecord.EXERCISE_TYPE_RUNNING -> "Run"
            ExerciseSessionRecord.EXERCISE_TYPE_WALKING -> "Walk"
            ExerciseSessionRecord.EXERCISE_TYPE_BIKING -> "Ride"
            ExerciseSessionRecord.EXERCISE_TYPE_HIKING -> "Hike"
            ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING -> "Strength"
            ExerciseSessionRecord.EXERCISE_TYPE_WEIGHTLIFTING -> "Weightlifting"
            ExerciseSessionRecord.EXERCISE_TYPE_YOGA -> "Yoga"
            ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_POOL -> "Swim"
            ExerciseSessionRecord.EXERCISE_TYPE_HIGH_INTENSITY_INTERVAL_TRAINING -> "HIIT"
            else -> "Workout"
        }
    }

    /**
     * @param cached previously saved summaries; heart-rate reductions for days older than
     * yesterday are reused so a sync only re-reads recent minutes.
     */
    suspend fun sync(cached: List<DaySummary>): List<DaySummary> {
        val today = LocalDate.now(zone)
        val from = today.minusDays(HISTORY_DAYS.toLong())
        val start = from.atStartOfDay(zone).toInstant()
        val end = Instant.now()
        val cachedByDate = cached.associateBy { it.date }

        val steps = dailyTotals(StepsRecord.COUNT_TOTAL, from, today.plusDays(1)) { it.toDouble() }
        val active = dailyTotals(ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL, from, today.plusDays(1)) { it.inKilocalories }
        val total = dailyTotals(TotalCaloriesBurnedRecord.ENERGY_TOTAL, from, today.plusDays(1)) { it.inKilocalories }
        val distance = dailyTotals(DistanceRecord.DISTANCE_TOTAL, from, today.plusDays(1)) { it.inMeters }

        val resting = meanPerDay(readAll(RestingHeartRateRecord::class, start, end), { it.time }, { it.beatsPerMinute.toDouble() })
        val hrv = meanPerDay(readAll(HeartRateVariabilityRmssdRecord::class, start, end), { it.time }, { it.heartRateVariabilityMillis })
        val resp = meanPerDay(readAll(RespiratoryRateRecord::class, start, end), { it.time }, { it.rate })
        val spo2 = meanPerDay(readAll(OxygenSaturationRecord::class, start, end), { it.time }, { it.percentage.value })
        val weight = lastPerDay(readAll(WeightRecord::class, start, end), { it.time }, { it.weight.inKilograms })
        val sleep = sleepFor(readAll(SleepSessionRecord::class, start.minusSeconds(SECONDS_PER_DAY), end))
        val exercises = readAll(ExerciseSessionRecord::class, start, end).groupBy { dateOf(it.startTime) }

        val out = ArrayList<DaySummary>()
        var date = from
        while (!date.isAfter(today)) {
            val old = cachedByDate[date]
            val reuseHr = old?.hrHist != null && date.isBefore(today.minusDays(1))
            var hist = old?.hrHist
            var hourly = old?.hourlyHr
            var hrDay: HeartRateDay? = null
            if (!reuseHr) {
                val dayStart = date.atStartOfDay(zone).toInstant()
                val dayEnd = date.plusDays(1).atStartOfDay(zone).toInstant()
                val records = readAll(HeartRateRecord::class, dayStart, minOf(dayEnd, end))
                val built = HeartRateDay()
                val dayStartMin = date.toEpochDay() * MINUTES_PER_DAY
                for (r in records) for (s in r.samples) {
                    built.add((localMinutes(s.time) - dayStartMin).toInt(), s.beatsPerMinute.toInt())
                }
                if (built.hasData) {
                    hrDay = built
                    hist = built.histogram()
                    hourly = built.hourly()
                } else {
                    hist = null
                    hourly = null
                }
            }

            val dayStartMin = date.toEpochDay() * MINUTES_PER_DAY
            val workouts = exercises[date]?.map { r ->
                val startMin = localMinutes(r.startTime)
                val duration = java.time.Duration.between(r.startTime, r.endTime).toMinutes().toInt()
                val from0 = (startMin - dayStartMin).toInt()
                Workout(
                    type = exerciseName(r),
                    startMin = startMin,
                    durationMin = duration,
                    avgHr = hrDay?.average(from0, from0 + duration)
                        ?: old?.workouts?.firstOrNull { it.startMin == startMin }?.avgHr,
                    source = r.metadata.dataOrigin.packageName,
                )
            } ?: emptyList()

            val day = DaySummary(
                date = date,
                steps = steps[date]?.toLong(),
                activeKcal = active[date],
                totalKcal = total[date],
                distanceM = distance[date],
                restingHr = resting[date] ?: hrDay?.lowestWindowAverage() ?: old?.restingHr,
                hrv = hrv[date],
                respRate = resp[date],
                spo2 = spo2[date],
                weightKg = weight[date],
                sleep = sleep[date],
                hrHist = hist,
                hourlyHr = hourly,
                workouts = workouts,
                sources = setOf(Source.HEALTH_CONNECT),
            )
            if (day.hasAnyData) out += day
            date = date.plusDays(1)
        }
        return out
    }

    companion object {
        const val PROVIDER_PACKAGE = "com.google.android.apps.healthdata"
        const val HISTORY_DAYS = 30
        private const val PAGE_SIZE = 1000
        private const val SECONDS_PER_DAY = 86_400L
        private const val MIN_SLEEP_SESSION_MIN = 60

        val PERMISSIONS: Set<String> = setOf(
            HealthPermission.getReadPermission(StepsRecord::class),
            HealthPermission.getReadPermission(DistanceRecord::class),
            HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class),
            HealthPermission.getReadPermission(TotalCaloriesBurnedRecord::class),
            HealthPermission.getReadPermission(HeartRateRecord::class),
            HealthPermission.getReadPermission(RestingHeartRateRecord::class),
            HealthPermission.getReadPermission(HeartRateVariabilityRmssdRecord::class),
            HealthPermission.getReadPermission(RespiratoryRateRecord::class),
            HealthPermission.getReadPermission(OxygenSaturationRecord::class),
            HealthPermission.getReadPermission(SleepSessionRecord::class),
            HealthPermission.getReadPermission(ExerciseSessionRecord::class),
            HealthPermission.getReadPermission(WeightRecord::class),
        )
    }
}
