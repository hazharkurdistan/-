package com.gallerysearch.app.ui.search

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.gallerysearch.app.data.local.entity.IndexedImageEntity
import com.gallerysearch.app.data.repository.GallerySearchRepository
import com.gallerysearch.app.data.repository.IndexStats
import com.gallerysearch.app.ocr.PersianTextNormalizer
import com.gallerysearch.app.permissions.GalleryAccessLevel
import com.gallerysearch.app.permissions.GalleryPermissions
import com.gallerysearch.app.worker.GalleryScanScheduler
import com.gallerysearch.app.worker.ScanProgressState
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import javax.inject.Inject

enum class ResultViewMode {
    LIST,
    GRID
}

data class SearchResultItem(
    val entity: IndexedImageEntity,
    val snippet: String,
    val matchRanges: List<IntRange>
)

data class SearchUiState(
    val query: String = "",
    val viewMode: ResultViewMode = ResultViewMode.LIST,
    val accessLevel: GalleryAccessLevel = GalleryAccessLevel.NONE,
    val stats: IndexStats = IndexStats(0, 0),
    val scanProgress: ScanProgressState = ScanProgressState(),
    val results: List<SearchResultItem> = emptyList(),
    val selectedImage: SearchResultItem? = null
)

@HiltViewModel
class SearchViewModel @Inject constructor(
    private val app: Application,
    private val repository: GallerySearchRepository
) : AndroidViewModel(app) {

    private val queryFlow = MutableStateFlow("")
    private val viewModeFlow = MutableStateFlow(ResultViewMode.LIST)
    private val accessLevelFlow = MutableStateFlow(GalleryPermissions.getGalleryAccessLevel(app))
    private val selectedImageIdFlow = MutableStateFlow<Long?>(null)

    @OptIn(FlowPreview::class, ExperimentalCoroutinesApi::class)
    private val searchResultsFlow = queryFlow
        .debounce(150)
        .distinctUntilChanged()
        .flatMapLatest { query ->
            repository.searchImages(query).map { entities ->
                entities.map { entity ->
                    val highlighted = PersianTextNormalizer.extractHighlightedSnippet(
                        rawOcrText = entity.rawOcrText,
                        rawQuery = query
                    )
                    SearchResultItem(
                        entity = entity,
                        snippet = highlighted.snippet,
                        matchRanges = highlighted.matchRanges
                    )
                }
            }
        }

    val uiState: StateFlow<SearchUiState> = combine(
        queryFlow,
        viewModeFlow,
        accessLevelFlow,
        repository.observeStats(),
        GalleryScanScheduler.observeInitialScanProgress(app),
        searchResultsFlow,
        selectedImageIdFlow
    ) { values ->
        val query = values[0] as String
        val viewMode = values[1] as ResultViewMode
        val accessLevel = values[2] as GalleryAccessLevel
        val stats = values[3] as IndexStats
        val scanProgress = values[4] as ScanProgressState
        @Suppress("UNCHECKED_CAST")
        val results = values[5] as List<SearchResultItem>
        val selectedId = values[6] as Long?

        SearchUiState(
            query = query,
            viewMode = viewMode,
            accessLevel = accessLevel,
            stats = stats,
            scanProgress = scanProgress,
            results = results,
            selectedImage = selectedId?.let { id -> results.firstOrNull { it.entity.mediaStoreId == id } }
        )
    }.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5_000),
        initialValue = SearchUiState(accessLevel = GalleryPermissions.getGalleryAccessLevel(app))
    )

    init {
        if (GalleryPermissions.hasAnyGalleryAccess(app)) {
            startInitialAndBackgroundSync(forceReplace = false)
        }
    }

    fun onQueryChanged(newQuery: String) {
        queryFlow.value = newQuery
    }

    fun clearQuery() {
        queryFlow.value = ""
    }

    fun toggleViewMode() {
        viewModeFlow.value = when (viewModeFlow.value) {
            ResultViewMode.LIST -> ResultViewMode.GRID
            ResultViewMode.GRID -> ResultViewMode.LIST
        }
    }

    fun onPermissionsUpdated() {
        val level = GalleryPermissions.getGalleryAccessLevel(app)
        accessLevelFlow.value = level
        if (level != GalleryAccessLevel.NONE) {
            startInitialAndBackgroundSync(forceReplace = true)
        }
    }

    fun triggerManualRescan() {
        if (GalleryPermissions.hasAnyGalleryAccess(app)) {
            startInitialAndBackgroundSync(forceReplace = true)
        }
    }

    fun openImage(mediaStoreId: Long) {
        selectedImageIdFlow.value = mediaStoreId
    }

    fun closeViewer() {
        selectedImageIdFlow.value = null
    }

    private fun startInitialAndBackgroundSync(forceReplace: Boolean) {
        GalleryScanScheduler.enqueueInitialOrManualScan(app, forceReplace = forceReplace)
        GalleryScanScheduler.ensureBackgroundMonitoringIfPermitted(app)
    }
}
