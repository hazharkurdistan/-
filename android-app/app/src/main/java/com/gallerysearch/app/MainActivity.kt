package com.gallerysearch.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.gallerysearch.app.permissions.GalleryPermissions
import com.gallerysearch.app.ui.search.SearchScreen
import com.gallerysearch.app.ui.search.SearchViewModel
import com.gallerysearch.app.ui.theme.GalleryTextSearchTheme
import com.gallerysearch.app.ui.viewer.FullImageViewerOverlay
import dagger.hilt.android.AndroidEntryPoint

@AndroidEntryPoint
class MainActivity : ComponentActivity() {

    private val viewModel: SearchViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        setContent {
            GalleryTextSearchTheme {
                val uiState by viewModel.uiState.collectAsStateWithLifecycle()

                val permissionLauncher = rememberLauncherForActivityResult(
                    contract = ActivityResultContracts.RequestMultiplePermissions()
                ) {
                    viewModel.onPermissionsUpdated()
                }

                SearchScreen(
                    uiState = uiState,
                    onQueryChange = viewModel::onQueryChanged,
                    onClearQuery = viewModel::clearQuery,
                    onToggleViewMode = viewModel::toggleViewMode,
                    onRequestPermission = {
                        permissionLauncher.launch(GalleryPermissions.requiredRuntimePermissions())
                    },
                    onRescanClick = viewModel::triggerManualRescan,
                    onImageClick = viewModel::openImage
                )

                val selectedItem = uiState.selectedImage
                if (selectedItem != null) {
                    BackHandler(onBack = viewModel::closeViewer)
                    FullImageViewerOverlay(
                        item = selectedItem,
                        onClose = viewModel::closeViewer
                    )
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        viewModel.onPermissionsUpdated()
    }
}
