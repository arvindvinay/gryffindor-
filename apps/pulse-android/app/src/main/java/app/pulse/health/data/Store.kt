package app.pulse.health.data

import android.content.Context
import app.pulse.health.model.Answer
import app.pulse.health.model.DaySummary
import app.pulse.health.model.Profile
import app.pulse.health.model.SleepSummary
import app.pulse.health.model.Workout
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.time.LocalDate

/**
 * Local persistence. Day summaries live in small JSON files in the app's private storage;
 * settings and the journal live in SharedPreferences. Nothing leaves the device.
 */
class Store(context: Context) {
    private val dir: File = context.filesDir
    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun loadDays(file: String): List<DaySummary> {
        val f = File(dir, file)
        if (!f.exists()) return emptyList()
        return try {
            val arr = JSONArray(f.readText())
            (0 until arr.length()).map { dayFromJson(arr.getJSONObject(it)) }
        } catch (e: Exception) {
            emptyList()
        }
    }

    fun saveDays(file: String, days: List<DaySummary>) {
        val arr = JSONArray()
        days.forEach { arr.put(dayToJson(it)) }
        File(dir, file).writeText(arr.toString())
    }

    fun deleteDays(file: String) {
        File(dir, file).delete()
    }

    var demoEnabled: Boolean
        get() = prefs.getBoolean(KEY_DEMO, false)
        set(v) = prefs.edit().putBoolean(KEY_DEMO, v).apply()

    var onboarded: Boolean
        get() = prefs.getBoolean(KEY_ONBOARDED, false)
        set(v) = prefs.edit().putBoolean(KEY_ONBOARDED, v).apply()

    var lastSyncMillis: Long
        get() = prefs.getLong(KEY_LAST_SYNC, 0L)
        set(v) = prefs.edit().putLong(KEY_LAST_SYNC, v).apply()

    var profile: Profile
        get() = Profile(
            age = prefs.getInt(KEY_AGE, Profile.DEFAULT_AGE),
            sleepGoalMin = prefs.getInt(KEY_SLEEP_GOAL, Profile.DEFAULT_SLEEP_GOAL_MIN),
            maxHrOverride = prefs.getInt(KEY_MAX_HR, 0).takeIf { it > 0 },
        )
        set(v) = prefs.edit()
            .putInt(KEY_AGE, v.age)
            .putInt(KEY_SLEEP_GOAL, v.sleepGoalMin)
            .putInt(KEY_MAX_HR, v.maxHrOverride ?: 0)
            .apply()

    /** date (ISO) -> habit key -> answer */
    fun loadJournal(): Map<String, Map<String, Answer>> {
        val raw = prefs.getString(KEY_JOURNAL, null) ?: return emptyMap()
        return try {
            val root = JSONObject(raw)
            val out = HashMap<String, Map<String, Answer>>()
            for (date in root.keys()) {
                val day = root.getJSONObject(date)
                val answers = HashMap<String, Answer>()
                for (habit in day.keys()) {
                    answers[habit] = Answer.entries.getOrElse(day.getInt(habit)) { Answer.NONE }
                }
                out[date] = answers
            }
            out
        } catch (e: Exception) {
            emptyMap()
        }
    }

    fun saveJournal(journal: Map<String, Map<String, Answer>>) {
        val root = JSONObject()
        for ((date, answers) in journal) {
            val day = JSONObject()
            for ((habit, answer) in answers) if (answer != Answer.NONE) day.put(habit, answer.ordinal)
            if (day.length() > 0) root.put(date, day)
        }
        prefs.edit().putString(KEY_JOURNAL, root.toString()).apply()
    }

    fun clearAll() {
        deleteDays(FILE_HEALTH_CONNECT)
        deleteDays(FILE_APPLE)
        prefs.edit().clear().apply()
    }

    companion object {
        const val FILE_HEALTH_CONNECT = "days_health_connect.json"
        const val FILE_APPLE = "days_apple_health.json"

        private const val PREFS_NAME = "pulse"
        private const val KEY_DEMO = "demo"
        private const val KEY_ONBOARDED = "onboarded"
        private const val KEY_LAST_SYNC = "last_sync"
        private const val KEY_AGE = "age"
        private const val KEY_SLEEP_GOAL = "sleep_goal"
        private const val KEY_MAX_HR = "max_hr"
        private const val KEY_JOURNAL = "journal"

        private fun JSONObject.optDoubleOrNull(k: String): Double? = if (has(k) && !isNull(k)) getDouble(k) else null
        private fun JSONObject.optLongOrNull(k: String): Long? = if (has(k) && !isNull(k)) getLong(k) else null
        private fun JSONObject.optIntOrNull(k: String): Int? = if (has(k) && !isNull(k)) getInt(k) else null

        private fun intList(arr: JSONArray?): List<Int>? =
            arr?.let { a -> (0 until a.length()).map { a.getInt(it) } }

        private fun putIfNotNull(o: JSONObject, k: String, v: Any?) {
            if (v != null) o.put(k, v)
        }

        fun dayToJson(d: DaySummary): JSONObject {
            val o = JSONObject()
            o.put("date", d.date.toString())
            putIfNotNull(o, "steps", d.steps)
            putIfNotNull(o, "activeKcal", d.activeKcal)
            putIfNotNull(o, "totalKcal", d.totalKcal)
            putIfNotNull(o, "distanceM", d.distanceM)
            putIfNotNull(o, "restingHr", d.restingHr)
            putIfNotNull(o, "hrv", d.hrv)
            putIfNotNull(o, "respRate", d.respRate)
            putIfNotNull(o, "spo2", d.spo2)
            putIfNotNull(o, "weightKg", d.weightKg)
            d.sleep?.let { s ->
                val so = JSONObject()
                so.put("startMin", s.startMin)
                so.put("endMin", s.endMin)
                so.put("inBedMin", s.inBedMin)
                so.put("asleepMin", s.asleepMin)
                so.put("deepMin", s.deepMin)
                so.put("remMin", s.remMin)
                so.put("lightMin", s.lightMin)
                so.put("awakeMin", s.awakeMin)
                so.put("interruptions", s.interruptions)
                o.put("sleep", so)
            }
            d.hrHist?.let { o.put("hrHist", JSONArray(it)) }
            d.hourlyHr?.let { o.put("hourlyHr", JSONArray(it)) }
            if (d.workouts.isNotEmpty()) {
                val arr = JSONArray()
                d.workouts.forEach { w ->
                    val wo = JSONObject()
                    wo.put("type", w.type)
                    wo.put("startMin", w.startMin)
                    wo.put("durationMin", w.durationMin)
                    putIfNotNull(wo, "kcal", w.kcal)
                    putIfNotNull(wo, "avgHr", w.avgHr)
                    wo.put("source", w.source)
                    arr.put(wo)
                }
                o.put("workouts", arr)
            }
            o.put("sources", JSONArray(d.sources.toList()))
            return o
        }

        fun dayFromJson(o: JSONObject): DaySummary {
            val sleep = o.optJSONObject("sleep")?.let { s ->
                SleepSummary(
                    startMin = s.getLong("startMin"),
                    endMin = s.getLong("endMin"),
                    inBedMin = s.getInt("inBedMin"),
                    asleepMin = s.getInt("asleepMin"),
                    deepMin = s.getInt("deepMin"),
                    remMin = s.getInt("remMin"),
                    lightMin = s.getInt("lightMin"),
                    awakeMin = s.getInt("awakeMin"),
                    interruptions = s.getInt("interruptions"),
                )
            }
            val workouts = o.optJSONArray("workouts")?.let { arr ->
                (0 until arr.length()).map { i ->
                    val w = arr.getJSONObject(i)
                    Workout(
                        type = w.getString("type"),
                        startMin = w.getLong("startMin"),
                        durationMin = w.getInt("durationMin"),
                        kcal = w.optDoubleOrNull("kcal"),
                        avgHr = w.optIntOrNull("avgHr"),
                        source = w.optString("source", ""),
                    )
                }
            } ?: emptyList()
            val sources = o.optJSONArray("sources")?.let { arr ->
                (0 until arr.length()).map { arr.getString(it) }.toSet()
            } ?: emptySet()
            return DaySummary(
                date = LocalDate.parse(o.getString("date")),
                steps = o.optLongOrNull("steps"),
                activeKcal = o.optDoubleOrNull("activeKcal"),
                totalKcal = o.optDoubleOrNull("totalKcal"),
                distanceM = o.optDoubleOrNull("distanceM"),
                restingHr = o.optDoubleOrNull("restingHr"),
                hrv = o.optDoubleOrNull("hrv"),
                respRate = o.optDoubleOrNull("respRate"),
                spo2 = o.optDoubleOrNull("spo2"),
                weightKg = o.optDoubleOrNull("weightKg"),
                sleep = sleep,
                hrHist = intList(o.optJSONArray("hrHist")),
                hourlyHr = intList(o.optJSONArray("hourlyHr")),
                workouts = workouts,
                sources = sources,
            )
        }
    }
}
