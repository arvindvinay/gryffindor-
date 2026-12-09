package app.pulse.health

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.sp
import androidx.health.connect.client.PermissionController
import app.pulse.health.data.HcStatus
import app.pulse.health.data.HealthConnectSource
import app.pulse.health.model.Answer
import app.pulse.health.model.Profile
import app.pulse.health.model.Workout
import app.pulse.health.ui.AppViewModel
import app.pulse.health.ui.BiologyScreen
import app.pulse.health.ui.DetailScreen
import app.pulse.health.ui.FitnessScreen
import app.pulse.health.ui.HomeScreen
import app.pulse.health.ui.JournalScreen
import app.pulse.health.ui.MetricDetailScreen
import app.pulse.health.ui.MetricKind
import app.pulse.health.ui.OnboardingScreen
import app.pulse.health.ui.Pal
import app.pulse.health.ui.PulseTheme
import app.pulse.health.ui.ScoreKind
import app.pulse.health.ui.SettingsScreen
import app.pulse.health.ui.UiState
import app.pulse.health.ui.WorkoutDetailScreen
import java.time.LocalDate

class MainActivity : ComponentActivity() {
    private val vm: AppViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { PulseTheme { PulseApp(vm) } }
    }

    override fun onResume() {
        super.onResume()
        vm.refresh()
    }
}

enum class Tab(val label: String, val emoji: String) {
    HOME("Home", "🏠"),
    JOURNAL("Journal", "📓"),
    FITNESS("Fitness", "🏃"),
    BIOLOGY("Biology", "❤️"),
}

/** A page opened on top of the tabs. Pages stack, so Back returns to the previous one. */
sealed interface Overlay {
    data class Detail(val kind: ScoreKind) : Overlay
    data class Metric(val kind: MetricKind) : Overlay
    data class WorkoutDetail(val date: LocalDate, val workout: Workout) : Overlay
    data object Settings : Overlay
}

/** Actions that need an Activity (permission sheet, file picker, Play Store). */
class SourceActions(
    val connectHealthConnect: () -> Unit,
    val importAppleHealth: () -> Unit,
)

private const val PLAY_STORE_PACKAGE = "com.android.vending"
private const val HEALTH_CONNECT_STORE_URI =
    "market://details?id=${HealthConnectSource.PROVIDER_PACKAGE}&url=healthconnect%3A%2F%2Fonboarding"
private val APPLE_EXPORT_MIME_TYPES = arrayOf("application/zip", "application/xml", "text/xml", "application/octet-stream", "*/*")

/** Everything the screens can ask the app to do. */
class AppEvents(
    val select: (LocalDate) -> Unit,
    val setAnswer: (LocalDate, String, Answer) -> Unit,
    val setDemo: (Boolean) -> Unit,
    val setProfile: (Profile) -> Unit,
    val refresh: () -> Unit,
    val deleteAllData: () -> Unit,
    val completeOnboarding: () -> Unit,
)

@Composable
fun PulseApp(vm: AppViewModel) {
    val state by vm.state.collectAsState()
    val context = LocalContext.current

    val permissionLauncher = rememberLauncherForActivityResult(
        PermissionController.createRequestPermissionResultContract(),
    ) { vm.onPermissionsResult() }
    val fileLauncher = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) vm.importApple(uri)
    }

    val actions = SourceActions(
        connectHealthConnect = {
            if (state.hcStatus == HcStatus.AVAILABLE) {
                permissionLauncher.launch(HealthConnectSource.PERMISSIONS)
            } else {
                try {
                    context.startActivity(
                        Intent(Intent.ACTION_VIEW, Uri.parse(HEALTH_CONNECT_STORE_URI))
                            .setPackage(PLAY_STORE_PACKAGE)
                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                    )
                } catch (e: Exception) {
                    // No Play Store on this device; the screen already explains what is needed.
                }
            }
        },
        importAppleHealth = { fileLauncher.launch(APPLE_EXPORT_MIME_TYPES) },
    )
    val events = remember(vm) {
        AppEvents(
            select = vm::select,
            setAnswer = vm::setAnswer,
            setDemo = vm::setDemo,
            setProfile = vm::setProfile,
            refresh = vm::refresh,
            deleteAllData = vm::deleteAllData,
            completeOnboarding = vm::completeOnboarding,
        )
    }
    PulseContent(state, actions, events)
}

/** The whole interface as a function of [state]; holds only navigation. */
@Composable
fun PulseContent(state: UiState, actions: SourceActions, events: AppEvents) {
    var tab by remember { mutableStateOf(Tab.HOME) }
    val pages = remember { mutableStateListOf<Overlay>() }
    val back: () -> Unit = { pages.removeLastOrNull() }
    val openScore: (ScoreKind) -> Unit = { pages += Overlay.Detail(it) }
    val openMetric: (MetricKind) -> Unit = { pages += Overlay.Metric(it) }
    val openWorkout: (LocalDate, Workout) -> Unit = { date, workout -> pages += Overlay.WorkoutDetail(date, workout) }

    BackHandler(enabled = pages.isNotEmpty(), onBack = back)

    if (!state.onboarded) {
        OnboardingScreen(state, actions, onDemo = {
            events.setDemo(true)
            events.completeOnboarding()
        }, onSkip = events.completeOnboarding)
        return
    }

    val page = pages.lastOrNull()
    if (page != null) {
        Box(Modifier.fillMaxSize().background(Pal.Bg)) {
            when (page) {
                is Overlay.Detail -> DetailScreen(state, page.kind, back, events.select, openMetric, openWorkout)
                is Overlay.Metric -> MetricDetailScreen(state, page.kind, back, events.select)
                is Overlay.WorkoutDetail -> WorkoutDetailScreen(state, page.date, page.workout, back)
                Overlay.Settings -> SettingsScreen(state, events, actions, back)
            }
        }
        return
    }

    Scaffold(
        containerColor = Pal.Bg,
        bottomBar = {
            NavigationBar(containerColor = Pal.Card) {
                Tab.entries.forEach { t ->
                    NavigationBarItem(
                        modifier = Modifier.testTag("tab-${t.label}"),
                        selected = tab == t,
                        onClick = { tab = t },
                        icon = { Text(t.emoji, fontSize = 20.sp) },
                        label = { Text(t.label, fontSize = 11.sp) },
                    )
                }
            }
        },
    ) { padding ->
        Box(Modifier.fillMaxSize().padding(padding)) {
            when (tab) {
                Tab.HOME -> HomeScreen(state, events.select, openScore, openMetric, openWorkout, onSettings = { pages += Overlay.Settings })
                Tab.JOURNAL -> JournalScreen(state, events.select, events.setAnswer)
                Tab.FITNESS -> FitnessScreen(state, events.select, openScore, openWorkout)
                Tab.BIOLOGY -> BiologyScreen(state, openMetric)
            }
        }
    }
}
