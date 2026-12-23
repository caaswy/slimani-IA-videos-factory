package com.slimani.aivideosfactory

import android.content.Context
import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import android.widget.VideoView
import android.widget.MediaController
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import java.io.File

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { MaterialTheme { Surface(Modifier.fillMaxSize()) { FactoryHome() } } }
    }
}

private data class ImportedVideo(val file: File, val displayName: String)

private fun importIntoPrivateStorage(context: Context, uri: Uri): ImportedVideo {
    val resolver = context.contentResolver
    val name = resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
        if (cursor.moveToFirst()) cursor.getString(0) else null
    } ?: "source-video"
    val safeName = name.substringAfterLast('/').replace(Regex("[^A-Za-z0-9._-]"), "_").take(100)
    val folder = File(context.filesDir, "projects/source").apply { mkdirs() }
    val destination = File(folder, System.currentTimeMillis().toString() + "_" + safeName)
    resolver.openInputStream(uri).use { input ->
        requireNotNull(input) { "Unable to open selected video." }.use { source ->
            destination.outputStream().use { output -> source.copyTo(output) }
        }
    }
    return ImportedVideo(destination, safeName)
}

@Composable
private fun FactoryHome() {
    val context = LocalContext.current
    var selected by remember { mutableStateOf<ImportedVideo?>(null) }
    var message by remember { mutableStateOf("Choose a source video. It stays in this phone's private app storage.") }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            runCatching { importIntoPrivateStorage(context, uri) }
                .onSuccess { selected = it; message = "Video imported. This Android app works independently of Windows." }
                .onFailure { message = "Import failed: ${it.message ?: "unknown error"}" }
        }
    }

    Column(
        modifier = Modifier.fillMaxSize().padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Text("Slimani AI Videos Factory", style = MaterialTheme.typography.headlineSmall)
        Text("Independent Android edition", style = MaterialTheme.typography.titleMedium)
        Text("Import • keep projects on this phone • preview • export when processing is available")
        Button(onClick = { picker.launch(arrayOf("video/*")) }) { Text("Choose video") }
        Text(message)
        selected?.let { video ->
            Card(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(video.displayName, style = MaterialTheme.typography.titleMedium)
                    Text("Size: ${video.file.length() / 1024} KB")
                    AndroidView(
                        modifier = Modifier.fillMaxWidth(),
                        factory = { viewContext -> VideoView(viewContext).apply {\n                            setMediaController(MediaController(viewContext).also { it.setAnchorView(this) })\n                            setVideoPath(video.file.absolutePath)\n                        } }
                    )
                }
            }
        }
        Text(
            "Prototype stage: AI scene generation, English voice-over, final MP4 rendering and export are not connected yet.",
            style = MaterialTheme.typography.bodySmall
        )
    }
}
