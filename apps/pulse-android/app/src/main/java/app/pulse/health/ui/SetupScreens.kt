package app.pulse.health.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.pulse.health.SourceActions
import app.pulse.health.data.HcStatus
import app.pulse.health.data.HealthConnectSource
import app.pulse.health.model.Profile
import app.pulse.health.score.ScoreEngine
import java.text.DateFormat
import java.util.Date

private const val MIN_AGE = 14
private const val MAX_AGE = 90
private const val SLEEP_GOAL_STEP_MIN = 15
private const val MIN_SLEEP_GOAL_MIN = 300
private const val MAX_SLEEP_GOAL_MIN = 600

private val HEALTH_CONNECT_READS = listOf(
    "Steps, distance and calories",
    "Heart rate, resting heart rate and HRV",
    "Sleep sessions and stages",
    "Workouts",
    "Respiratory rate, blood oxygen and weight",
)

private val APPLE_EXPORT_STEPS = listOf(
    "On the iPhone, open the Health app and tap your picture, top right.",
    "Scroll down and tap “Export All Health Data”. It can take a few minutes.",
    "Save or send export.zip to this Android phone (Google Drive, email or a cable).",
    "Tap “Choose export file” below and pick export.zip.",
)

@Composable
fun HealthConnectCard(state: UiState, actions: SourceActions) {
    PCard {
        Text("Health Connect", fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
        Label("Fitbit, Pixel Watch, Samsung, Garmin and other Android wearables")
        Spacer(Modifier.height(10.dp))
        Body("Pulse asks to read only. It never writes or shares your data:")
        HEALTH_CONNECT_READS.forEach { Body("•  $it", Pal.Muted) }
        Spacer(Modifier.height(10.dp))
        val granted = state.hcGrantedCount
        val total = HealthConnectSource.PERMISSIONS.size
        when (state.hcStatus) {
            HcStatus.AVAILABLE -> {
                if (granted > 0) Pill("Connected · $granted of $total data types allowed", Pal.Recovery)
                Spacer(Modifier.height(8.dp))
                Button(onClick = actions.connectHealthConnect, modifier = Modifier.fillMaxWidth()) {
                    Text(if (granted > 0) "Review permissions" else "Connect Health Connect")
                }
            }
            HcStatus.NEEDS_UPDATE -> {
                Body("Health Connect needs to be installed or updated first.", Pal.Warn)
                Spacer(Modifier.height(8.dp))
                Button(onClick = actions.connectHealthConnect, modifier = Modifier.fillMaxWidth()) { Text("Open Play Store") }
            }
            HcStatus.UNAVAILABLE -> Body("Health Connect is not available on this device.", Pal.Bad)
        }
        if (granted > 0) {
            Spacer(Modifier.height(8.dp))
            EmptyNote("If a score stays empty, open your wearable's own app (Fitbit, Samsung Health, Garmin Connect and so on) and turn on sharing to Health Connect.")
        }
    }
}

@Composable
fun AppleHealthCard(state: UiState, actions: SourceActions) {
    PCard {
        Text("Apple Health (Apple Watch)", fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
        Label("Import from an iPhone export file")
        Spacer(Modifier.height(10.dp))
        Body("An Apple Watch only pairs with an iPhone, so its data reaches Android through an export file. The file is read on this phone and never uploaded.")
        Spacer(Modifier.height(8.dp))
        APPLE_EXPORT_STEPS.forEachIndexed { i, step -> Body("${i + 1}.  $step", Pal.Muted) }
        Spacer(Modifier.height(10.dp))
        val imp = state.importState
        if (state.appleDays > 0) Pill("${state.appleDays} days imported", Pal.Recovery)
        if (imp.running) {
            Spacer(Modifier.height(8.dp))
            Pill("Reading… ${"%,d".format(imp.records)} records", Pal.Sleep)
        }
        imp.message?.let {
            Spacer(Modifier.height(8.dp))
            Body(it, Pal.Muted)
        }
        Spacer(Modifier.height(8.dp))
        OutlinedButton(onClick = actions.importAppleHealth, enabled = !imp.running, modifier = Modifier.fillMaxWidth()) {
            Text(if (state.appleDays > 0) "Import a newer export" else "Choose export file")
        }
    }
}

@Composable
fun OnboardingScreen(state: UiState, actions: SourceActions, onDemo: () -> Unit, onSkip: () -> Unit) {
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(Dim.Pad),
        verticalArrangement = Arrangement.spacedBy(Dim.Gap),
    ) {
        Spacer(Modifier.height(24.dp))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center) {
            ScoreRing("Strain", 62, Pal.Strain, 72.dp)
            ScoreRing("Recovery", 78, Pal.Recovery, 72.dp)
            ScoreRing("Sleep", 85, Pal.Sleep, 72.dp)
        }
        Text("Pulse", fontSize = 34.sp, fontWeight = FontWeight.Bold)
        Body("Strain, recovery and sleep from your own data, with a clear reason behind every score. Everything stays on this phone.", Pal.Muted)
        Spacer(Modifier.height(4.dp))
        HealthConnectCard(state, actions)
        AppleHealthCard(state, actions)
        PCard {
            Text("Just looking?", fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
            Body("Explore the app with clearly labelled sample data. You can connect a source later in Settings.", Pal.Muted)
            Spacer(Modifier.height(8.dp))
            OutlinedButton(onClick = onDemo, modifier = Modifier.fillMaxWidth()) { Text("Explore with demo data") }
        }
        TextButton(onClick = onSkip, modifier = Modifier.align(Alignment.CenterHorizontally)) { Text("Skip for now") }
        EmptyNote("Pulse is not a medical device and does not give medical advice.")
    }
}

@Composable
private fun Stepper(label: String, value: String, onMinus: () -> Unit, onPlus: () -> Unit) {
    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, fontSize = 15.sp, modifier = Modifier.weight(1f))
        OutlinedButton(onClick = onMinus) { Text("–") }
        Text(value, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(horizontal = 12.dp))
        OutlinedButton(onClick = onPlus) { Text("+") }
    }
}

@Composable
fun SettingsScreen(state: UiState, vm: AppViewModel, actions: SourceActions, onBack: () -> Unit) {
    var confirmDelete by remember { mutableStateOf(false) }
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(Dim.Pad),
        verticalArrangement = Arrangement.spacedBy(Dim.Gap),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("‹", fontSize = 30.sp, modifier = Modifier.clickable(onClick = onBack).padding(end = 14.dp))
            Text("Settings", fontSize = 24.sp, fontWeight = FontWeight.Bold)
        }

        SectionTitle("Data sources")
        HealthConnectCard(state, actions)
        if (state.hcGrantedCount > 0) {
            PCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("Health Connect sync", fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                        val last = if (state.lastSyncMillis > 0) {
                            DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT).format(Date(state.lastSyncMillis))
                        } else "never"
                        Label("Last synced: $last · ${state.hcDays} days stored")
                    }
                    Spacer(Modifier.width(8.dp))
                    OutlinedButton(onClick = vm::refresh, enabled = !state.syncing) { Text(if (state.syncing) "Syncing…" else "Sync now") }
                }
            }
        }
        AppleHealthCard(state, actions)
        EmptyNote("When both sources have data for the same day, Health Connect wins field by field and Apple Health fills the gaps.")

        SectionTitle("Profile")
        PCard {
            val p = state.profile
            Stepper("Age", "${p.age}", { vm.setProfile(p.copy(age = (p.age - 1).coerceAtLeast(MIN_AGE))) }, { vm.setProfile(p.copy(age = (p.age + 1).coerceAtMost(MAX_AGE))) })
            Stepper(
                "Sleep goal", ScoreEngine.fmtDuration(p.sleepGoalMin),
                { vm.setProfile(p.copy(sleepGoalMin = (p.sleepGoalMin - SLEEP_GOAL_STEP_MIN).coerceAtLeast(MIN_SLEEP_GOAL_MIN))) },
                { vm.setProfile(p.copy(sleepGoalMin = (p.sleepGoalMin + SLEEP_GOAL_STEP_MIN).coerceAtMost(MAX_SLEEP_GOAL_MIN))) },
            )
            Spacer(Modifier.height(4.dp))
            Label("Max heart rate used for zones: ${p.maxHr} bpm (${Profile.MAX_HR_AGE_BASE} − age)")
        }

        SectionTitle("App")
        PCard {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("Demo data", fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                    Label("Shown only while no real source has data")
                }
                Switch(checked = state.demo, onCheckedChange = vm::setDemo)
            }
        }
        PCard {
            Text("Delete all my data", fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = Pal.Bad)
            Label("Removes everything Pulse stored on this phone: synced days, imports, journal and settings.")
            Spacer(Modifier.height(8.dp))
            OutlinedButton(onClick = { confirmDelete = true }) { Text("Delete…", color = Pal.Bad) }
        }
        EmptyNote("Pulse 0.1 · Your health data stays on this device. Pulse is not a medical device and does not give medical advice.")
    }

    if (confirmDelete) {
        AlertDialog(
            onDismissRequest = { confirmDelete = false },
            title = { Text("Delete all Pulse data?") },
            text = { Text("This removes synced days, Apple Health imports, your journal and settings from this phone. It cannot be undone. Data in Health Connect itself is not touched.") },
            confirmButton = {
                TextButton(onClick = {
                    confirmDelete = false
                    vm.deleteAllData()
                    onBack()
                }) { Text("Delete", color = Pal.Bad) }
            },
            dismissButton = { TextButton(onClick = { confirmDelete = false }) { Text("Cancel") } },
        )
    }
}
