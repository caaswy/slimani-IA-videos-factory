package com.slimani.aivideosfactory

import android.content.Context
import android.media.MediaMetadataRetriever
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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { MaterialTheme { Surface(Modifier.fillMaxSize()) { FactoryHome() } } }
    }
}

private data class ImportedVideo(val file: File, val displayName: String)
private data class VideoFacts(val durationMs: Long, val width: Int, val height: Int, val rotation: String)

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

private fun readVideoFacts(file: File): VideoFacts {
    val retriever = MediaMetadataRetriever()
    try {
        retriever.setDataSource(file.absolutePath)
        return VideoFacts(
            durationMs = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L,
            width = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0,
            height = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0,
            rotation = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION) ?: "0"
        )
    } finally {
        retriever.release()
    }
}

/** Creates a local preparation record only; no AI generation is claimed here. */
private fun saveProductionPlan(context: Context, video: ImportedVideo, topic: String, facts: VideoFacts): File {
    require(topic.isNotBlank()) { "Enter the video's topic first." }
    val jobs = File(context.filesDir, "projects/jobs").apply { mkdirs() }
    val project = File(jobs, "project_" + System.currentTimeMillis() + ".json")
    val prompts = JSONArray().put(
        JSONObject().put("scene", 1).put("purpose", "Opening").put("imagePrompt", "Create a completely original cinematic establishing image about: $topic. Do not reproduce any source-video frame.")
    ).put(
        JSONObject().put("scene", 2).put("purpose", "Main explanation").put("imagePrompt", "Create a completely original explanatory visual about: $topic. Do not reproduce any source-video frame.")
    ).put(
        JSONObject().put("scene", 3).put("purpose", "Conclusion").put("imagePrompt", "Create a completely original cinematic closing visual about: $topic. Do not reproduce any source-video frame.")
    )
    val json = JSONObject()
        .put("projectName", video.displayName)
        .put("topic", topic.trim())
        .put("sourceVideoUsedForFinalRender", false)
        .put("sourceVideoName", video.displayName)
        .put("sourceDurationMs", facts.durationMs)
        .put("sourceWidth", facts.width)
        .put("sourceHeight", facts.height)
        .put("sourceRotation", facts.rotation)
        .put("sourceSizeBytes", video.file.length())
        .put("status", "prepared_not_generated")
        .put("storyboardDraft", prompts)
        .put("note", "Preparation only. AI image generation, English narration generation and MP4 rendering are not yet implemented in this Android build.")
    project.writeText(json.toString(2))
    return project
}

@Composable
private fun FactoryHome() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var selected by remember { mutableStateOf<ImportedVideo?>(null) }
    var topic by remember { mutableStateOf("") }
    var message by remember { mutableStateOf("Choose a source video. It stays in this phone's private app storage.") }
    var facts by remember { mutableStateOf<VideoFacts?>(null) }
    var busy by remember { mutableStateOf(false) }
    var planPath by remember { mutableStateOf<String?>(null) }

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            busy = true
            scope.launch {
                runCatching { withContext(Dispatchers.IO) { importIntoPrivateStorage(context, uri) } }
                    .onSuccess {
                        selected = it
                        facts = null
                        planPath = null
                        topic = ""
                        message = "Video imported successfully. Enter its topic to prepare a production plan."
                    }
                    .onFailure { message = "Import failed: ${it.message ?: "unknown error"}" }
                busy = false
            }
        }
    }

    Column(
        modifier = Modifier.fillMaxSize().padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Text("Slimani AI Videos Factory", style = MaterialTheme.typography.headlineSmall)
        Text("Independent Android edition", style = MaterialTheme.typography.titleMedium)
        Text("Import • private storage • preview • local project preparation")
        Button(onClick = { picker.launch(arrayOf("video/*")) }, enabled = !busy) { Text("Choose video") }
        Text(message)

        selected?.let { video ->
            Card(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(video.displayName, style = MaterialTheme.typography.titleMedium)
                    Text("Size: ${video.file.length() / 1024} KB")
                    AndroidView(
                        modifier = Modifier.fillMaxWidth().heightIn(min = 180.dp, max = 260.dp),
                        factory = { viewContext -> VideoView(viewContext).apply {
                            setMediaController(MediaController(viewContext).also { it.setAnchorView(this) })
                            setVideoPath(video.file.absolutePath)
                        } }
                    )
                }
            }

            OutlinedTextField(
                value = topic,
                onValueChange = { topic = it },
                modifier = Modifier.fillMaxWidth(),
                label = { Text("What is this video about?") },
                placeholder = { Text("Enter the subject in a few words") },
                enabled = !busy,
                singleLine = true
            )

            Button(
                onClick = {
                    busy = true
                    message = "Reading video properties and preparing your local project..."
                    scope.launch {
                        runCatching {
                            withContext(Dispatchers.IO) {
                                val metadata = readVideoFacts(video.file)
                                val saved = saveProductionPlan(context, video, topic, metadata)
                                metadata to saved
                            }
                        }.onSuccess { (metadata, saved) ->
                            facts = metadata
                            planPath = saved.absolutePath
                            message = "Production plan prepared and saved privately on this phone."
                        }.onFailure {
                            message = "Could not prepare project: ${it.message ?: "unknown error"}"
                        }
                        busy = false
                    }
                },
                enabled = !busy && topic.isNotBlank(),
                modifier = Modifier.fillMaxWidth()
            ) { Text(if (busy) "Preparing..." else "Prepare production plan") }

            facts?.let {
                Text("Video: ${it.width} × ${it.height} • ${it.durationMs / 1000} seconds")
            }
            planPath?.let {
                Text("Saved locally: projects/jobs • project JSON created")
                Text("Next stage: connect on-device AI image generation, English voice-over and MP4 rendering. This preparation step does not create the final video yet.", style = MaterialTheme.typography.bodySmall)
            }
        }
    }
}
