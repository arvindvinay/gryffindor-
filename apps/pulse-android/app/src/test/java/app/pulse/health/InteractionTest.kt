package app.pulse.health

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import app.pulse.health.data.DemoData
import app.pulse.health.model.Answer
import app.pulse.health.model.Habits
import app.pulse.health.model.Profile
import app.pulse.health.score.ScoreEngine
import app.pulse.health.ui.MetricKind
import app.pulse.health.ui.PulseTheme
import app.pulse.health.ui.UiState
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.time.LocalDate

private const val TEST_SDK = 34
private const val TEST_HOUR = 14
private const val DAYS_BACK = 3L

/** Taps through the real interface to prove that every card leads somewhere. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [TEST_SDK])
class InteractionTest {
    @get:Rule
    val compose = createComposeRule()

    private val today: LocalDate = LocalDate.of(2026, 12, 1)
    private val answers = ArrayList<Triple<LocalDate, String, Answer>>()
    private var state by mutableStateOf(UiState())

    @Before
    fun show() {
        val days = DemoData.generate(today)
        state = UiState(
            loading = false,
            days = days,
            scores = ScoreEngine.compute(days, Profile(), today, TEST_HOUR),
            today = today,
            selected = today,
            demo = true,
            onboarded = true,
        )
        val events = AppEvents(
            select = { state = state.copy(selected = it) },
            setAnswer = { date, habit, answer -> answers += Triple(date, habit, answer) },
            setDemo = {},
            setProfile = {},
            refresh = {},
            deleteAllData = {},
            completeOnboarding = {},
        )
        compose.setContent { PulseTheme { PulseContent(state, SourceActions({}, {}), events) } }
    }

    private fun tap(tag: String) = compose.onNodeWithTag(tag).performScrollTo().performClick()
    private fun back() = compose.onNodeWithTag("back").performClick()

    @Test
    fun everyRingOpensItsScorePage() {
        listOf("Strain", "Recovery", "Sleep").forEach { ring ->
            tap("ring-$ring")
            compose.onNodeWithText("Why this score").assertExists()
            back()
            compose.onNodeWithTag("ring-$ring").assertIsDisplayed()
        }
    }

    @Test
    fun stressCardOpensItsPage() {
        tap("card-stress")
        compose.onNodeWithText("How these work").assertExists()
    }

    @Test
    fun everyHealthTileOpensItsHistory() {
        val tiles = listOf(
            MetricKind.RESTING_HR, MetricKind.HRV, MetricKind.RESP_RATE, MetricKind.SPO2,
            MetricKind.SLEEP, MetricKind.STEPS, MetricKind.ACTIVE_KCAL, MetricKind.DISTANCE,
        )
        tiles.forEach { kind ->
            tap("tile-${kind.title}")
            compose.onNodeWithText(kind.about).assertExists()
            back()
        }
    }

    @Test
    fun pickingADayOnAMetricPageChangesTheDate() {
        tap("tile-Steps")
        tap("day-$DAYS_BACK")
        assertEquals(today.minusDays(DAYS_BACK), state.selected)
    }

    @Test
    fun pagesStackAndBackReturnsOneStep() {
        tap("ring-Recovery")
        compose.onNodeWithText("HRV ›").performScrollTo().performClick()
        compose.onNodeWithText(MetricKind.HRV.about).assertExists()
        back()
        compose.onNodeWithText("Why this score").assertExists()
        back()
        compose.onNodeWithTag("ring-Recovery").assertIsDisplayed()
    }

    @Test
    fun bottomTabsSwitchScreens() {
        compose.onNodeWithTag("tab-Journal").performClick()
        compose.onNodeWithText("Insights").assertExists()
        compose.onNodeWithTag("tab-Fitness").performClick()
        compose.onNodeWithText("Training load").assertExists()
        compose.onNodeWithTag("tab-Biology").performClick()
        compose.onNodeWithTag("bio-HRV").assertExists()
        compose.onNodeWithTag("tab-Home").performClick()
        compose.onNodeWithTag("ring-Sleep").assertIsDisplayed()
    }

    @Test
    fun journalAnswerIsRecorded() {
        val habit = Habits.ALL.first()
        compose.onNodeWithTag("tab-Journal").performClick()
        tap("answer-${habit.key}-yes")
        assertEquals(listOf(Triple(today, habit.key, Answer.YES)), answers)
    }

    @Test
    fun fitnessCardsAndWorkoutsOpen() {
        compose.onNodeWithTag("tab-Fitness").performClick()
        tap("card-load")
        compose.onNodeWithText("Why this score").assertExists()
        back()
        compose.onAllNodesWithTag("workout").onFirst().performScrollTo().performClick()
        compose.onNodeWithText("That day").assertExists()
    }

    @Test
    fun biologyCardOpensItsHistory() {
        compose.onNodeWithTag("tab-Biology").performClick()
        tap("bio-Weight")
        compose.onNodeWithText(MetricKind.WEIGHT.about).assertExists()
    }

    @Test
    fun settingsOpensAndCloses() {
        tap("settings")
        compose.onNodeWithText("Data sources").assertExists()
        back()
        compose.onNodeWithTag("ring-Sleep").assertIsDisplayed()
    }
}
