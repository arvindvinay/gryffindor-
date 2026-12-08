package app.pulse.health.data

import android.content.Context
import android.net.Uri
import android.util.Xml
import app.pulse.health.model.DaySummary
import app.pulse.health.model.MINUTES_PER_DAY
import app.pulse.health.model.SleepSummary
import app.pulse.health.model.Source
import app.pulse.health.model.Workout
import org.xmlpull.v1.XmlPullParser
import java.io.BufferedInputStream
import java.io.InputStream
import java.time.LocalDate
import java.util.zip.ZipInputStream

/**
 * Imports an Apple Health export (export.zip or export.xml from the iPhone Health app).
 * An Apple Watch only pairs with an iPhone, so this file is the only way its data can reach
 * an Android phone. The file is streamed and parsed on the device; nothing is uploaded.
 */
class AppleHealthImporter(private val context: Context) {

    private class SleepAcc {
        var start = Long.MAX_VALUE
        var end = Long.MIN_VALUE
        var inBed = 0
        var deep = 0
        var rem = 0
        var light = 0
        var awake = 0
        var interruptions = 0
        val asleep: Int get() = deep + rem + light
    }

    private class DayAcc {
        val steps = HashMap<String, Double>()
        val active = HashMap<String, Double>()
        val basal = HashMap<String, Double>()
        val distance = HashMap<String, Double>()
        val resting = ArrayList<Double>()
        val hrv = ArrayList<Double>()
        val resp = ArrayList<Double>()
        val spo2 = ArrayList<Double>()
        var weight: Double? = null
        val hr = HeartRateDay()
        val sleepBySource = HashMap<String, SleepAcc>()
        val workouts = ArrayList<Workout>()
    }

    /**
     * @param onProgress called with the number of records read so far.
     * @return summaries for the most recent [KEEP_DAYS] days found in the file.
     */
    fun import(uri: Uri, onProgress: (Long) -> Unit): List<DaySummary> {
        val resolver = context.contentResolver
        val raw = resolver.openInputStream(uri) ?: throw IllegalArgumentException("Could not open the file")
        return raw.use { input ->
            val buffered = BufferedInputStream(input, BUFFER_BYTES)
            buffered.mark(ZIP_MAGIC.size)
            val head = ByteArray(ZIP_MAGIC.size)
            val read = buffered.read(head)
            buffered.reset()
            val isZip = read == ZIP_MAGIC.size && head.contentEquals(ZIP_MAGIC)
            if (!isZip) {
                parse(buffered, onProgress)
            } else {
                val zip = ZipInputStream(buffered)
                var result: List<DaySummary>? = null
                while (result == null) {
                    val entry = zip.nextEntry ?: break
                    if (!entry.isDirectory && entry.name.endsWith(EXPORT_FILE_NAME)) {
                        result = parse(zip, onProgress)
                    }
                }
                result ?: throw IllegalArgumentException("No export.xml found inside the zip file")
            }
        }
    }

    private fun parse(stream: InputStream, onProgress: (Long) -> Unit): List<DaySummary> {
        val parser = Xml.newPullParser()
        parser.setFeature(XmlPullParser.FEATURE_PROCESS_NAMESPACES, false)
        parser.setInput(stream, null)

        val days = HashMap<Long, DayAcc>()
        var newestDay = Long.MIN_VALUE
        var count = 0L
        var pendingWorkout: Workout? = null
        var pendingWorkoutDay = 0L

        fun acc(epochDay: Long): DayAcc? {
            if (epochDay > newestDay) newestDay = epochDay
            if (epochDay < newestDay - KEEP_DAYS) return null
            return days.getOrPut(epochDay) { DayAcc() }
        }

        var event = parser.eventType
        while (event != XmlPullParser.END_DOCUMENT) {
            if (event == XmlPullParser.START_TAG) {
                when (parser.name) {
                    TAG_RECORD -> {
                        count++
                        if (count % PROGRESS_EVERY == 0L) onProgress(count)
                        handleRecord(parser, ::acc)
                    }
                    TAG_WORKOUT -> {
                        val start = parseMinutes(parser.getAttributeValue(null, ATTR_START))
                        val durationRaw = parser.getAttributeValue(null, "duration")?.toDoubleOrNull()
                        val unit = parser.getAttributeValue(null, "durationUnit") ?: "min"
                        val type = parser.getAttributeValue(null, "workoutActivityType") ?: ""
                        if (start != null && durationRaw != null) {
                            val minutes = when (unit) {
                                "s" -> durationRaw / 60
                                "hr" -> durationRaw * 60
                                else -> durationRaw
                            }
                            pendingWorkoutDay = start / MINUTES_PER_DAY
                            pendingWorkout = Workout(
                                type = workoutName(type),
                                startMin = start,
                                durationMin = minutes.toInt(),
                                kcal = parser.getAttributeValue(null, "totalEnergyBurned")?.toDoubleOrNull(),
                                source = parser.getAttributeValue(null, ATTR_SOURCE) ?: "",
                            )
                        }
                    }
                    TAG_WORKOUT_STATS -> {
                        val w = pendingWorkout
                        if (w != null && w.kcal == null &&
                            parser.getAttributeValue(null, ATTR_TYPE) == TYPE_ACTIVE_ENERGY
                        ) {
                            pendingWorkout = w.copy(kcal = parser.getAttributeValue(null, "sum")?.toDoubleOrNull())
                        }
                    }
                }
            } else if (event == XmlPullParser.END_TAG && parser.name == TAG_WORKOUT) {
                val w = pendingWorkout
                if (w != null) acc(pendingWorkoutDay)?.workouts?.add(w)
                pendingWorkout = null
            }
            event = parser.next()
        }
        onProgress(count)

        val cutoff = newestDay - KEEP_DAYS
        return days.entries
            .filter { it.key >= cutoff }
            .sortedBy { it.key }
            .mapNotNull { (epochDay, a) -> build(epochDay, a) }
    }

    private fun handleRecord(parser: XmlPullParser, acc: (Long) -> DayAcc?) {
        val type = parser.getAttributeValue(null, ATTR_TYPE) ?: return
        val startStr = parser.getAttributeValue(null, ATTR_START) ?: return
        val start = parseMinutes(startStr) ?: return
        val day = start / MINUTES_PER_DAY
        val source = parser.getAttributeValue(null, ATTR_SOURCE) ?: ""

        if (type == TYPE_SLEEP) {
            val end = parseMinutes(parser.getAttributeValue(null, ATTR_END)) ?: return
            val minutes = (end - start).toInt()
            if (minutes <= 0) return
            // A night belongs to the day it ends on: anything starting after noon counts for tomorrow.
            val sleepDay = (start + SLEEP_DAY_SHIFT_MIN) / MINUTES_PER_DAY
            val a = acc(sleepDay) ?: return
            val s = a.sleepBySource.getOrPut(source) { SleepAcc() }
            val value = parser.getAttributeValue(null, ATTR_VALUE) ?: ""
            when {
                value.endsWith("InBed") -> s.inBed += minutes
                value.endsWith("AsleepDeep") -> s.deep += minutes
                value.endsWith("AsleepREM") -> s.rem += minutes
                value.endsWith("AsleepCore") || value.endsWith("AsleepUnspecified") || value.endsWith("Asleep") -> s.light += minutes
                value.endsWith("Awake") -> {
                    s.awake += minutes
                    s.interruptions++
                }
                else -> return
            }
            if (start < s.start) s.start = start
            if (end > s.end) s.end = end
            return
        }

        val value = parser.getAttributeValue(null, ATTR_VALUE)?.toDoubleOrNull() ?: return
        val a = acc(day) ?: return
        when (type) {
            TYPE_STEPS -> addTo(a.steps, source, value)
            TYPE_ACTIVE_ENERGY -> addTo(a.active, source, toKcal(value, parser.getAttributeValue(null, ATTR_UNIT)))
            TYPE_BASAL_ENERGY -> addTo(a.basal, source, toKcal(value, parser.getAttributeValue(null, ATTR_UNIT)))
            TYPE_DISTANCE -> addTo(a.distance, source, toMeters(value, parser.getAttributeValue(null, ATTR_UNIT)))
            TYPE_HEART_RATE -> a.hr.add((start % MINUTES_PER_DAY).toInt(), value.toInt())
            TYPE_RESTING_HR -> a.resting += value
            TYPE_HRV -> a.hrv += value
            TYPE_RESP -> a.resp += value
            TYPE_SPO2 -> a.spo2 += if (value <= 1.0) value * 100 else value
            TYPE_BODY_MASS -> a.weight = toKg(value, parser.getAttributeValue(null, ATTR_UNIT))
        }
    }

    private fun build(epochDay: Long, a: DayAcc): DaySummary? {
        val sleepAcc = a.sleepBySource.values.maxByOrNull { it.asleep }
        val sleep = sleepAcc?.takeIf { it.asleep >= MIN_SLEEP_MIN }?.let { s ->
            val span = (s.end - s.start).toInt()
            SleepSummary(
                startMin = s.start,
                endMin = s.end,
                inBedMin = maxOf(s.inBed, s.asleep + s.awake, minOf(span, MAX_IN_BED_MIN)),
                asleepMin = s.asleep,
                deepMin = s.deep,
                remMin = s.rem,
                lightMin = s.light,
                awakeMin = s.awake,
                interruptions = s.interruptions,
            )
        }
        val active = a.active.values.maxOrNull()
        val basal = a.basal.values.maxOrNull()
        val day = DaySummary(
            date = LocalDate.ofEpochDay(epochDay),
            steps = a.steps.values.maxOrNull()?.toLong(),
            activeKcal = active,
            totalKcal = if (active != null && basal != null) active + basal else null,
            distanceM = a.distance.values.maxOrNull(),
            restingHr = a.resting.takeIf { it.isNotEmpty() }?.average() ?: a.hr.lowestWindowAverage(),
            hrv = a.hrv.takeIf { it.isNotEmpty() }?.average(),
            respRate = a.resp.takeIf { it.isNotEmpty() }?.average(),
            spo2 = a.spo2.takeIf { it.isNotEmpty() }?.average(),
            weightKg = a.weight,
            sleep = sleep,
            hrHist = if (a.hr.hasData) a.hr.histogram() else null,
            hourlyHr = if (a.hr.hasData) a.hr.hourly() else null,
            workouts = a.workouts.map { w ->
                val from = (w.startMin % MINUTES_PER_DAY).toInt()
                w.copy(avgHr = a.hr.average(from, from + w.durationMin))
            },
            sources = setOf(Source.APPLE_HEALTH),
        )
        return day.takeIf { it.hasAnyData }
    }

    companion object {
        const val KEEP_DAYS = 120L
        private const val EXPORT_FILE_NAME = "export.xml"
        private const val BUFFER_BYTES = 1 shl 16
        private const val PROGRESS_EVERY = 20_000L
        private const val SLEEP_DAY_SHIFT_MIN = 720L
        private const val MIN_SLEEP_MIN = 60
        private const val MAX_IN_BED_MIN = 960
        private val ZIP_MAGIC = byteArrayOf(0x50, 0x4B, 0x03, 0x04)

        private const val TAG_RECORD = "Record"
        private const val TAG_WORKOUT = "Workout"
        private const val TAG_WORKOUT_STATS = "WorkoutStatistics"
        private const val ATTR_TYPE = "type"
        private const val ATTR_START = "startDate"
        private const val ATTR_END = "endDate"
        private const val ATTR_VALUE = "value"
        private const val ATTR_UNIT = "unit"
        private const val ATTR_SOURCE = "sourceName"

        private const val TYPE_STEPS = "HKQuantityTypeIdentifierStepCount"
        private const val TYPE_ACTIVE_ENERGY = "HKQuantityTypeIdentifierActiveEnergyBurned"
        private const val TYPE_BASAL_ENERGY = "HKQuantityTypeIdentifierBasalEnergyBurned"
        private const val TYPE_DISTANCE = "HKQuantityTypeIdentifierDistanceWalkingRunning"
        private const val TYPE_HEART_RATE = "HKQuantityTypeIdentifierHeartRate"
        private const val TYPE_RESTING_HR = "HKQuantityTypeIdentifierRestingHeartRate"
        private const val TYPE_HRV = "HKQuantityTypeIdentifierHeartRateVariabilitySDNN"
        private const val TYPE_RESP = "HKQuantityTypeIdentifierRespiratoryRate"
        private const val TYPE_SPO2 = "HKQuantityTypeIdentifierOxygenSaturation"
        private const val TYPE_BODY_MASS = "HKQuantityTypeIdentifierBodyMass"
        private const val TYPE_SLEEP = "HKCategoryTypeIdentifierSleepAnalysis"

        private const val KCAL_PER_KJ = 0.239006
        private const val METERS_PER_MILE = 1609.344
        private const val KG_PER_LB = 0.45359237
        private const val WORKOUT_PREFIX = "HKWorkoutActivityType"

        /** "2026-08-14 12:44:08 -0500" -> local wall-clock minutes since epoch day 0. */
        fun parseMinutes(s: String?): Long? {
            if (s == null || s.length < 16) return null
            return try {
                val year = s.substring(0, 4).toInt()
                val month = s.substring(5, 7).toInt()
                val day = s.substring(8, 10).toInt()
                val hour = s.substring(11, 13).toInt()
                val minute = s.substring(14, 16).toInt()
                LocalDate.of(year, month, day).toEpochDay() * MINUTES_PER_DAY + hour * 60 + minute
            } catch (e: Exception) {
                null
            }
        }

        private fun addTo(map: HashMap<String, Double>, key: String, v: Double) {
            map[key] = (map[key] ?: 0.0) + v
        }

        private fun toKcal(v: Double, unit: String?): Double = if (unit == "kJ") v * KCAL_PER_KJ else v

        private fun toMeters(v: Double, unit: String?): Double = when (unit) {
            "km" -> v * 1000
            "mi" -> v * METERS_PER_MILE
            else -> v
        }

        private fun toKg(v: Double, unit: String?): Double = if (unit == "lb") v * KG_PER_LB else v

        private fun workoutName(hkType: String): String {
            val raw = hkType.removePrefix(WORKOUT_PREFIX)
            if (raw.isEmpty()) return "Workout"
            return raw.replace(Regex("([a-z])([A-Z])"), "$1 $2")
        }
    }
}
