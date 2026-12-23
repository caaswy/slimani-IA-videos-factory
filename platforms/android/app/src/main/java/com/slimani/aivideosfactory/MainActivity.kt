package com.slimani.aivideosfactory

import android.content.Context
import android.media.MediaMetadataRetriever
import android.media.MediaPlayer
import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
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
import java.util.Locale

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { MaterialTheme { Surface(Modifier.fillMaxSize()) { FactoryHome() } } }
    }
}

private data class ImportedVideo(val file: File, val displayName: String)
private data class VideoFacts(val durationMs: Long, val width: Int, val height: Int, val rotation: String)

private fun buildEnglishNarrationDraft(topic: String): String {
    val subject = topic.trim().trimEnd('.', '!', '?')
    return "Welcome. Today, we explore $subject.\\n\\n" +
        "First, let's understand the key ideas behind $subject and why they matter. " +
        "We will look at the important details, connect the main points, and make the subject easier to understand.\\n\\n" +
        "As we continue, keep in mind how these ideas relate to the bigger picture. " +
        "A clear understanding of the basics helps us see what makes $subject interesting and important.\\n\\n" +
        "That brings us to the end of this overview. Thank you for watching, and join us for the next video."
}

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
    var narrationStatus by remember { mutableStateOf("English narration has not been created yet.") }
    var narrationText by remember { mutableStateOf<String?>(null) }
    var narrationAudioFile by remember { mutableStateOf<File?>(null) }
    val ttsReady = remember { mutableStateOf(false) }
    val tts = remember(context) {
        TextToSpeech(context) { status -> ttsReady.value = status == TextToSpeech.SUCCESS }
    }
    DisposableEffect(tts) {
        tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String) { narrationStatus = "Creating English voice audio..." }
            override fun onDone(utteranceId: String) {
                val audio = narrationAudioFile
                narrationStatus = if (audio != null && audio.exists() && audio.length() > 0L) {
                    "English voice audio saved on this phone (${audio.length() / 1024} KB)."
                } else {
                    "Speech engine finished, but no audio file was found. Check the installed Android speech engine."
                }
            }
            @Deprecated("Deprecated in Java")
            override fun onError(utteranceId: String) { narrationStatus = "Phone text-to-speech could not create the audio file." }
            override fun onError(utteranceId: String, errorCode: Int) { narrationStatus = "Voice generation failed (code $errorCode)." }
        })
        onDispose {
            tts.stop()
            tts.shutdown()
        }
    }

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            busy = true
            scope.launch {
                runCatching { withContext(Dispatchers.IO) { importIntoPrivateStorage(context, uri) } }
                    .onSuccess {
                        selected = it
                        facts = null
                        planPath = null
                        narrationText = null
                        narrationAudioFile = null
                        narrationStatus = "English narration has not been created yet."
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
                Button(
                    onClick = {
                        val script = buildEnglishNarrationDraft(topic)
                        narrationText = script
                        narrationStatus = "Preparing English narration with your phone's installed speech engine..."
                        scope.launch {
                            runCatching {
                                withContext(Dispatchers.IO) {
                                    val folder = File(context.filesDir, "projects/jobs/narration").apply { mkdirs() }
                                    val base = "narration_" + System.currentTimeMillis()
                                    val textFile = File(folder, "$base.txt").apply { writeText(script) }
                                    val audioFile = File(folder, "$base.wav")
                                    textFile to audioFile
                                }
                            }.onSuccess { (textFile, audioFile) ->
                                val language = tts.setLanguage(Locale.UK)
                                if (!ttsReady.value || language < TextToSpeech.LANG_AVAILABLE) {
                                    narrationStatus = "The phone's English text-to-speech voice is unavailable. Install an English voice in Android text-to-speech settings."
                                } else {
                                    narrationAudioFile = audioFile
                                    val result = tts.synthesizeToFile(script, Bundle(), audioFile, audioFile.name)
                                    narrationStatus = if (result == TextToSpeech.SUCCESS) {
                                        "Narration requested. Audio will be saved in the app's private project folder."
                                    } else {
                                        "The phone's speech engine rejected the narration request."
                                    }
                                }
                            }.onFailure {
                                narrationStatus = "Could not save narration: ${it.message ?: "unknown error"}"
                            }
                        }
                    },
                    enabled = !busy && ttsReady.value,
                    modifier = Modifier.fillMaxWidth()
                ) { Text("Create English voice-over draft") }
                Text(narrationStatus, style = MaterialTheme.typography.bodySmall)
                narrationAudioFile?.takeIf { it.exists() && it.length() > 0L }?.let { audio ->
                    Button(
                        onClick = {
                            runCatching {
                                MediaPlayer.create(context, Uri.fromFile(audio))?.also { player ->
                                    player.setOnCompletionListener { it.release() }
                                    player.setOnErrorListener { media, _, _ -> media.release(); true }
                                    player.start()
                                } ?: error("Android could not open the generated voice file.")
                            }.onFailure {
                                narrationStatus = "Could not play narration: ${it.message ?: "unknown error"}"
                            }
                        },
                        modifier = Modifier.fillMaxWidth()
                    ) { Text("Play English voice-over") }
                }
                narrationText?.let { script ->
                    Text("English narration script", style = MaterialTheme.typography.titleSmall)
                    Text(script, style = MaterialTheme.typography.bodySmall)
                }
                Text("This is a template-based English script spoken by your phone's installed text-to-speech engine. It is not AI-written narration, AI image generation or a finished MP4. The original source video is not included in the final output.", style = MaterialTheme.typography.bodySmall)
            }
        }
    }
}
