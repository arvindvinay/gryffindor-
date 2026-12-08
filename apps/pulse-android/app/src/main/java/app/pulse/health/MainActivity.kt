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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.sp
import androidx.health.connect.client.PermissionController
import app.pulse.health.data.HcStatus
import app.pulse.health.data.HealthConnectSource
import app.pulse.health.ui.AppViewModel
import app.pulse.health.ui.BiologyScreen
import app.pulse.health.ui.DetailScreen
import app.pulse.health.ui.FitnessScreen
import app.pulse.health.ui.HomeScreen
import app.pulse.health.ui.JournalScreen
import app.pulse.health.ui.OnboardingScreen
import app.pulse.health.ui.Pal
import app.pulse.health.ui.PulseTheme
import app.pulse.health.ui.ScoreKind
import app.pulse.health.ui.SettingsScreen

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

/** A screen shown on top of the tabs. */
sealed interface Overlay {
    data class Detail(val kind: ScoreKind) : Overlay
    data object Settings : Overlay
}

/** Actions that need an Activity (permission sheet, file picker, Play Store). */
class SourceActions(
    val connectHealthConnect: () -> Unit,
    val importAppleHealth: () -> Unit,
)

private const val HEALTH_CONNECT_STORE_URI =
    "market://details?id=${HealthConnectSource.PROVIDER_PACKAGE}&url=healthconnect%3A%2F%2Fonboarding"
private val APPLE_EXPORT_MIME_TYPES = arrayOf("application/zip", "application/xml", "text/xml", "application/octet-stream", "*/*")

@Composable
fun PulseApp(vm: AppViewModel) {
    val state by vm.state.collectAsState()
    val context = LocalContext.current
    var tab by remember { mutableStateOf(Tab.HOME) }
    var overlay by remember { mutableStateOf<Overlay?>(null) }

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
                            .setPackage("com.android.vending")
                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                    )
                } catch (e: Exception) {
                    // No Play Store on this device; the screen already explains what is needed.
                }
            }
        },
        importAppleHealth = { fileLauncher.launch(APPLE_EXPORT_MIME_TYPES) },
    )

    BackHandler(enabled = overlay != null) { overlay = null }

    if (!state.onboarded) {
        OnboardingScreen(state, actions, onDemo = {
            vm.setDemo(true)
            vm.completeOnboarding()
        }, onSkip = { vm.completeOnboarding() })
        return
    }

    val current = overlay
    if (current != null) {
        Box(Modifier.fillMaxSize().background(Pal.Bg)) {
            when (current) {
                is Overlay.Detail -> DetailScreen(state, current.kind, onBack = { overlay = null }, onSelect = vm::select)
                Overlay.Settings -> SettingsScreen(state, vm, actions, onBack = { overlay = null })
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
                Tab.HOME -> HomeScreen(
                    state,
                    onSelect = vm::select,
                    onOpen = { overlay = Overlay.Detail(it) },
                    onSettings = { overlay = Overlay.Settings },
                )
                Tab.JOURNAL -> JournalScreen(state, onSelect = vm::select, onAnswer = vm::setAnswer)
                Tab.FITNESS -> FitnessScreen(state, onSelect = vm::select, onOpen = { overlay = Overlay.Detail(it) })
                Tab.BIOLOGY -> BiologyScreen(state)
            }
        }
    }
}
