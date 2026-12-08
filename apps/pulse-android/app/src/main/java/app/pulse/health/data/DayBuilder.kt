package app.pulse.health.data

import app.pulse.health.model.HOURS_PER_DAY
import app.pulse.health.model.HrHist
import app.pulse.health.model.MINUTES_PER_DAY

/**
 * Collects heart-rate samples for one day and reduces them to a per-minute average,
 * a histogram of minutes per bpm bin, and an hourly average.
 */
class HeartRateDay {
    private val sum = IntArray(MINUTES_PER_DAY)
    private val count = IntArray(MINUTES_PER_DAY)

    fun add(minuteOfDay: Int, bpm: Int) {
        if (minuteOfDay !in 0 until MINUTES_PER_DAY || bpm !in MIN_VALID_BPM..MAX_VALID_BPM) return
        sum[minuteOfDay] += bpm
        count[minuteOfDay]++
    }

    val hasData: Boolean get() = count.any { it > 0 }

    fun minuteBpm(minuteOfDay: Int): Int? =
        if (count[minuteOfDay] > 0) sum[minuteOfDay] / count[minuteOfDay] else null

    fun histogram(): List<Int> {
        val hist = IntArray(HrHist.BINS)
        for (m in 0 until MINUTES_PER_DAY) {
            val bpm = minuteBpm(m) ?: continue
            hist[HrHist.binOf(bpm)]++
        }
        return hist.toList()
    }

    fun hourly(): List<Int> = (0 until HOURS_PER_DAY).map { h ->
        var s = 0
        var c = 0
        for (m in h * MINUTES_PER_HOUR until (h + 1) * MINUTES_PER_HOUR) {
            val bpm = minuteBpm(m) ?: continue
            s += bpm
            c++
        }
        if (c > 0) s / c else 0
    }

    /** Average bpm between two minutes of this day, or null if there are no samples. */
    fun average(fromMinute: Int, toMinuteExclusive: Int): Int? {
        var s = 0
        var c = 0
        for (m in fromMinute.coerceAtLeast(0) until toMinuteExclusive.coerceAtMost(MINUTES_PER_DAY)) {
            val bpm = minuteBpm(m) ?: continue
            s += bpm
            c++
        }
        return if (c > 0) s / c else null
    }

    /** Lowest 5-minute average, a fallback resting heart rate when the source gives none. */
    fun lowestWindowAverage(): Double? {
        var best: Double? = null
        var m = 0
        while (m + RESTING_WINDOW_MIN <= MINUTES_PER_DAY) {
            var s = 0
            var c = 0
            for (k in m until m + RESTING_WINDOW_MIN) {
                val bpm = minuteBpm(k) ?: continue
                s += bpm
                c++
            }
            if (c == RESTING_WINDOW_MIN) {
                val avg = s.toDouble() / c
                if (best == null || avg < best) best = avg
            }
            m += RESTING_WINDOW_MIN
        }
        return best
    }

    companion object {
        const val MINUTES_PER_HOUR = 60
        private const val MIN_VALID_BPM = 25
        private const val MAX_VALID_BPM = 240
        private const val RESTING_WINDOW_MIN = 5
    }
}
