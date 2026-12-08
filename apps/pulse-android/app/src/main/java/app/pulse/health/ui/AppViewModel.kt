package app.pulse.health.ui

import android.app.Application
import android.net.Uri
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import app.pulse.health.data.AppleHealthImporter
import app.pulse.health.data.DemoData
import app.pulse.health.data.HcStatus
import app.pulse.health.data.HealthConnectSource
import app.pulse.health.data.Store
import app.pulse.health.model.Answer
import app.pulse.health.model.DaySummary
import app.pulse.health.model.Profile
import app.pulse.health.model.mergeDays
import app.pulse.health.score.DayScores
import app.pulse.health.score.ScoreEngine
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.LocalDate
import java.time.LocalTime

data class ImportState(
    val running: Boolean = false,
    val records: Long = 0,
    val message: String? = null,
)

data class UiState(
    val loading: Boolean = true,
    val syncing: Boolean = false,
    val days: List<DaySummary> = emptyList(),
    val scores: Map<LocalDate, DayScores> = emptyMap(),
    val today: LocalDate = LocalDate.now(),
    val selected: LocalDate = LocalDate.now(),
    val hcStatus: HcStatus = HcStatus.UNAVAILABLE,
    val hcGrantedCount: Int = 0,
    val hcDays: Int = 0,
    val appleDays: Int = 0,
    val demo: Boolean = false,
    val onboarded: Boolean = false,
    val profile: Profile = Profile(),
    val journal: Map<String, Map<String, Answer>> = emptyMap(),
    val importState: ImportState = ImportState(),
    val lastSyncMillis: Long = 0,
) {
    val day: DaySummary? get() = days.firstOrNull { it.date == selected }
    val dayScores: DayScores? get() = scores[selected]
    val hasRealData: Boolean get() = hcDays > 0 || appleDays > 0
}

class AppViewModel(app: Application) : AndroidViewModel(app) {
    private val store = Store(app)
    private val healthConnect = HealthConnectSource(app)
    private val apple = AppleHealthImporter(app)

    private var hcDays: List<DaySummary> = emptyList()
    private var appleDays: List<DaySummary> = emptyList()

    /** False until the saved days are loaded, so an early sync cannot race the first load. */
    private var ready = false
    private var refreshJob: Job? = null

    private val _state = MutableStateFlow(UiState())
    val state: StateFlow<UiState> = _state

    init {
        viewModelScope.launch {
            withContext(Dispatchers.IO) {
                hcDays = store.loadDays(Store.FILE_HEALTH_CONNECT)
                appleDays = store.loadDays(Store.FILE_APPLE)
            }
            _state.update {
                it.copy(
                    demo = store.demoEnabled,
                    onboarded = store.onboarded,
                    profile = store.profile,
                    journal = store.loadJournal(),
                    lastSyncMillis = store.lastSyncMillis,
                )
            }
            recompute()
            ready = true
            refresh()
        }
    }

    /** Re-read Health Connect if it is available and at least one permission is granted. */
    fun refresh() {
        if (!ready || refreshJob?.isActive == true) return
        refreshJob = viewModelScope.launch {
            val status = healthConnect.status()
            val today = LocalDate.now()
            val keepSelection = _state.value.selected != _state.value.today
            _state.update {
                it.copy(hcStatus = status, today = today, selected = if (keepSelection) it.selected else today)
            }
            if (status != HcStatus.AVAILABLE) {
                recompute()
                return@launch
            }
            val granted = healthConnect.grantedPermissions().intersect(HealthConnectSource.PERMISSIONS)
            _state.update { it.copy(hcGrantedCount = granted.size) }
            if (granted.isEmpty()) {
                recompute()
                return@launch
            }
            _state.update { it.copy(syncing = true) }
            try {
                val synced = withContext(Dispatchers.IO) {
                    val days = healthConnect.sync(hcDays)
                    store.saveDays(Store.FILE_HEALTH_CONNECT, days)
                    days
                }
                hcDays = synced
                val now = System.currentTimeMillis()
                store.lastSyncMillis = now
                _state.update { it.copy(lastSyncMillis = now) }
            } catch (e: Exception) {
                // Keep the cached days; the Settings screen shows the last successful sync time.
            }
            _state.update { it.copy(syncing = false) }
            recompute()
        }
    }

    fun onPermissionsResult() {
        completeOnboarding()
        refresh()
    }

    fun completeOnboarding() {
        store.onboarded = true
        _state.update { it.copy(onboarded = true) }
    }

    fun setDemo(enabled: Boolean) {
        store.demoEnabled = enabled
        _state.update { it.copy(demo = enabled) }
        viewModelScope.launch { recompute() }
    }

    fun setProfile(profile: Profile) {
        store.profile = profile
        _state.update { it.copy(profile = profile) }
        viewModelScope.launch { recompute() }
    }

    fun select(date: LocalDate) {
        if (date.isAfter(_state.value.today)) return
        _state.update { it.copy(selected = date) }
    }

    fun setAnswer(date: LocalDate, habit: String, answer: Answer) {
        val key = date.toString()
        val journal = _state.value.journal.toMutableMap()
        val dayAnswers = (journal[key] ?: emptyMap()).toMutableMap()
        dayAnswers[habit] = answer
        journal[key] = dayAnswers
        store.saveJournal(journal)
        _state.update { it.copy(journal = journal) }
    }

    fun importApple(uri: Uri) {
        if (_state.value.importState.running) return
        completeOnboarding()
        _state.update { it.copy(importState = ImportState(running = true)) }
        viewModelScope.launch {
            try {
                val days = withContext(Dispatchers.IO) {
                    val parsed = apple.import(uri) { n ->
                        _state.update { it.copy(importState = ImportState(running = true, records = n)) }
                    }
                    // Merge with any earlier import so a newer export adds days without duplicates.
                    val merged = mergeDays(parsed, appleDays)
                    store.saveDays(Store.FILE_APPLE, merged)
                    merged
                }
                appleDays = days
                _state.update {
                    it.copy(importState = ImportState(message = "Imported ${days.size} days from Apple Health."))
                }
            } catch (e: Exception) {
                _state.update {
                    it.copy(importState = ImportState(message = "Import failed: ${e.message ?: "unknown error"}"))
                }
            }
            recompute()
        }
    }

    fun deleteAllData() {
        viewModelScope.launch {
            withContext(Dispatchers.IO) { store.clearAll() }
            hcDays = emptyList()
            appleDays = emptyList()
            _state.update {
                UiState(loading = false, hcStatus = it.hcStatus, hcGrantedCount = it.hcGrantedCount, onboarded = false)
            }
        }
    }

    private suspend fun recompute() {
        val snapshot = _state.value
        val today = LocalDate.now()
        val hour = LocalTime.now().hour
        val result = withContext(Dispatchers.Default) {
            val real = mergeDays(hcDays, appleDays)
            val days = if (real.isEmpty() && snapshot.demo) DemoData.generate(today) else real
            days to ScoreEngine.compute(days, snapshot.profile, today, hour)
        }
        _state.update {
            it.copy(
                loading = false,
                days = result.first,
                scores = result.second,
                today = today,
                hcDays = hcDays.size,
                appleDays = appleDays.size,
            )
        }
    }
}
