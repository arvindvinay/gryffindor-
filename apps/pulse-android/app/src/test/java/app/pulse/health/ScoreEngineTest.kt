package app.pulse.health

import app.pulse.health.model.DaySummary
import app.pulse.health.model.HrHist
import app.pulse.health.model.Profile
import app.pulse.health.model.SleepSummary
import app.pulse.health.model.mergeDays
import app.pulse.health.score.Baselines
import app.pulse.health.score.LoadStatus
import app.pulse.health.score.ScoreEngine
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

class ScoreEngineTest {
    private val profile = Profile(age = 30)
    private val day0: LocalDate = LocalDate.of(2026, 12, 1)

    private fun hist(vararg bpmToMinutes: Pair<Int, Int>): List<Int> {
        val h = IntArray(HrHist.BINS)
        for ((bpm, minutes) in bpmToMinutes) h[HrHist.binOf(bpm)] += minutes
        return h.toList()
    }

    private fun sleep(asleep: Int, awake: Int = 20, deep: Int = 70, rem: Int = 100) = SleepSummary(
        startMin = 0, endMin = 420, inBedMin = asleep + awake, asleepMin = asleep,
        deepMin = deep, remMin = rem, lightMin = asleep - deep - rem, awakeMin = awake, interruptions = 2,
    )

    @Test
    fun zonesFollowShareOfMaxHeartRate() {
        assertEquals(0, ScoreEngine.zoneOf(80, 190))
        assertEquals(1, ScoreEngine.zoneOf(100, 190))
        assertEquals(3, ScoreEngine.zoneOf(140, 190))
        assertEquals(5, ScoreEngine.zoneOf(185, 190))
    }

    @Test
    fun strainRisesWithLoadAndStaysInRange() {
        val easy = ScoreEngine.strainFromLoad(20.0)
        val hard = ScoreEngine.strainFromLoad(300.0)
        assertTrue(easy < hard)
        assertTrue(easy in 0..100 && hard in 0..100)
        assertEquals(0, ScoreEngine.strainFromLoad(0.0))
    }

    @Test
    fun hardMinutesCountMoreThanEasyMinutes() {
        val easy = ScoreEngine.loadOf(ScoreEngine.zoneMinutes(hist(105 to 30), profile.maxHr))!!
        val hard = ScoreEngine.loadOf(ScoreEngine.zoneMinutes(hist(175 to 30), profile.maxHr))!!
        assertTrue(hard > easy * 5)
    }

    @Test
    fun sleepScoreNeedsASession() {
        val s = ScoreEngine.sleepScore(DaySummary(day0), 480)
        assertNull(s.value)
        assertTrue(s.missing.isNotEmpty())
    }

    @Test
    fun longerSleepScoresHigher() {
        val short = ScoreEngine.sleepScore(DaySummary(day0, sleep = sleep(300)), 480).value!!
        val full = ScoreEngine.sleepScore(DaySummary(day0, sleep = sleep(480)), 480).value!!
        assertTrue(full > short)
    }

    @Test
    fun recoveryImprovesWithHigherHrvAndLowerRestingHr() {
        val base = Baselines(hrv = 50.0, restingHr = 58.0, asleepMin = 440.0, respRate = 14.0)
        val okSleep = ScoreEngine.sleepScore(DaySummary(day0, sleep = sleep(450)), 480)
        val good = ScoreEngine.recoveryScore(DaySummary(day0, hrv = 62.0, restingHr = 54.0), base, okSleep, 30).value!!
        val bad = ScoreEngine.recoveryScore(DaySummary(day0, hrv = 38.0, restingHr = 64.0), base, okSleep, 30).value!!
        assertTrue(good > bad)
    }

    @Test
    fun recoveryIsNullWithoutAnyCoreInput() {
        val base = Baselines(null, null, null, null)
        val noSleep = ScoreEngine.sleepScore(DaySummary(day0), 480)
        assertNull(ScoreEngine.recoveryScore(DaySummary(day0), base, noSleep, null).value)
    }

    @Test
    fun targetDropsWhenRecoveryIsLow() {
        val high = ScoreEngine.targetFor(80)!!
        val low = ScoreEngine.targetFor(20)!!
        assertTrue(high.first > low.last)
        assertNull(ScoreEngine.targetFor(null))
    }

    @Test
    fun cardioLoadCalibratesThenClassifies() {
        assertEquals(LoadStatus.CALIBRATING, ScoreEngine.cardioLoad(listOf(50.0, 60.0)).status)
        val steady = List(28) { 100.0 }
        assertEquals(LoadStatus.PRODUCTIVE, ScoreEngine.cardioLoad(steady).status)
        val spike = List(21) { 60.0 } + List(7) { 200.0 }
        assertEquals(LoadStatus.OVERREACHING, ScoreEngine.cardioLoad(spike).status)
        val drop = List(21) { 150.0 } + List(7) { 30.0 }
        assertEquals(LoadStatus.DETRAINING, ScoreEngine.cardioLoad(drop).status)
    }

    @Test
    fun computeProducesAScoreSetForEveryDay() {
        val days = (0 until 10).map { i ->
            DaySummary(
                date = day0.plusDays(i.toLong()), steps = 8000, restingHr = 56.0 + i % 3, hrv = 48.0 + i,
                sleep = sleep(420 + i * 5), hrHist = hist(70 to 900, 110 to 60, 150 to 25),
                hourlyHr = List(24) { 60 + it },
            )
        }
        val scores = ScoreEngine.compute(days, profile, day0.plusDays(9), 15)
        assertEquals(10, scores.size)
        val last = scores.getValue(day0.plusDays(9))
        assertNotNull(last.recovery.value)
        assertNotNull(last.strain.value)
        assertNotNull(last.sleep.value)
        assertTrue(last.plan.isNotEmpty())
        assertNull(last.energyHourly[20])
    }

    @Test
    fun mergeFillsGapsFromLowerPrioritySource() {
        val a = listOf(DaySummary(day0, steps = 5000, sources = setOf("a")))
        val b = listOf(DaySummary(day0, steps = 9999, restingHr = 55.0, sources = setOf("b")))
        val merged = mergeDays(a, b).single()
        assertEquals(5000L, merged.steps)
        assertEquals(55.0, merged.restingHr!!, 0.0)
        assertEquals(setOf("a", "b"), merged.sources)
    }

    @Test
    fun clockFormatting() {
        assertEquals("12:05 AM", ScoreEngine.fmtClock(5))
        assertEquals("1:30 PM", ScoreEngine.fmtClock(13 * 60 + 30))
        assertEquals("7h 5m", ScoreEngine.fmtDuration(425))
    }
}
