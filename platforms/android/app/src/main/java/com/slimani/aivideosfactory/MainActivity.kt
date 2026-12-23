package com.slimani.aivideosfactory

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.LinearGradient
import android.graphics.Shader
import android.graphics.Typeface
import android.media.MediaMetadataRetriever
import android.media.MediaPlayer
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.OpenableColumns
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.widget.VideoView
import android.widget.MediaController
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.foundation.rememberScrollState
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
import kotlin.math.max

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
    return "Welcome. Today, we explore $subject.\n\n" +
        "First, let's understand the key ideas behind $subject and why they matter. " +
        "We will look at the important details, connect the main points, and make the subject easier to understand.\n\n" +
        "As we continue, keep in mind how these ideas relate to the bigger picture. " +
        "A clear understanding of the basics helps us see what makes $subject interesting and important.\n\n" +
        "That brings us to the end of this overview. Thank you for watching, and join us for the next video."
}


private fun createOriginalSceneCard(context: Context, topic: String, index: Int, label: String, destination: File) {
    val width = 1280
    val height = 720
    val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val palettes = listOf(
        intArrayOf(0xFF101B35.toInt(), 0xFF245B72.toInt()),
        intArrayOf(0xFF24143D.toInt(), 0xFF74436C.toInt()),
        intArrayOf(0xFF102D2A.toInt(), 0xFF39765D.toInt())
    )
    val palette = palettes[index % palettes.size]
    val background = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        shader = LinearGradient(0f, 0f, width.toFloat(), height.toFloat(), palette[0], palette[1], Shader.TileMode.CLAMP)
    }
    canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), background)
    val glow = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0x22FFFFFF }
    canvas.drawCircle(1050f - index * 55f, 170f + index * 40f, 230f, glow)
    val line = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = 0x66FFFFFF
        strokeWidth = 3f
        style = Paint.Style.STROKE
    }
    canvas.drawRoundRect(RectF(70f, 70f, 1210f, 650f), 34f, 34f, line)
    val small = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = 0xFFBCE7E2.toInt()
        textSize = 28f
        typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
        letterSpacing = 0.08f
    }
    canvas.drawText("SLIMANI  /  ORIGINAL STORY", 112f, 145f, small)
    val title = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = 0xFFFFFFFF.toInt()
        textSize = 68f
        typeface = Typeface.create("sans-serif", Typeface.BOLD)
        setShadowLayer(12f, 0f, 4f, 0x88000000.toInt())
    }
    val words = topic.trim().split(Regex("\\s+"))
    val lines = mutableListOf<String>()
    var current = ""
    for (word in words) {
        val candidate = if (current.isEmpty()) word else "$current $word"
        if (title.measureText(candidate) > 1020f && current.isNotEmpty()) {
            lines.add(current)
            current = word
        } else current = candidate
    }
    if (current.isNotBlank()) lines.add(current)
    lines.take(3).forEachIndexed { lineIndex, text ->
        canvas.drawText(text, 112f, 300f + lineIndex * 82f, title)
    }
    val subtitle = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = 0xFFE2F0F4.toInt()
        textSize = 34f
        typeface = Typeface.create("sans-serif", Typeface.NORMAL)
    }
    canvas.drawText(label.uppercase(Locale.UK), 112f, 535f, subtitle)
    val marker = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFF8CE0C7.toInt() }
    canvas.drawRoundRect(RectF(112f, 570f, 112f + 110f + index * 24f, 582f), 6f, 6f, marker)
    destination.parentFile?.mkdirs()
    destination.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    bitmap.recycle()
}

@OptIn(UnstableApi::class)
private fun exportOriginalSlideVideo(
    context: Context,
    topic: String,
    narrationAudio: File,
    output: File,
    onComplete: (String) -> Unit
) {
    require(narrationAudio.exists() && narrationAudio.length() > 0L) { "Create the English voice-over first." }
    val retriever = MediaMetadataRetriever()
    val durationMs = try {
        retriever.setDataSource(narrationAudio.absolutePath)
        retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
    } finally {
        retriever.release()
    }
    require(durationMs > 0L) { "Could not read the narration audio duration. Please regenerate the voice-over." }
    val sceneFolder = File(output.parentFile, "scenes").apply { mkdirs() }
    val labels = listOf("THE BIG PICTURE", "KEY IDEAS", "WHY IT MATTERS")
    val sceneItems = labels.mapIndexed { index, label ->
        val imageFile = File(sceneFolder, "scene_${index + 1}.png")
        createOriginalSceneCard(context, topic, index, label, imageFile)
        val itemDuration = if (index == labels.lastIndex) durationMs - (durationMs / 3L) * 2L else durationMs / 3L
        val image = MediaItem.Builder()
            .setUri(Uri.fromFile(imageFile))
            .setImageDurationMs(max(1500L, itemDuration))
            .build()
        EditedMediaItem.Builder(image).setFrameRate(30).build()
    }
    val audioItem = EditedMediaItem.Builder(MediaItem.fromUri(Uri.fromFile(narrationAudio))).build()
    val videoSequence = EditedMediaItemSequence.Builder(sceneItems).build()
    val audioSequence = EditedMediaItemSequence.Builder(listOf(audioItem)).build()
    val composition = Composition.Builder(listOf(videoSequence, audioSequence)).build()
    val transformer = Transformer.Builder(context)
        .setVideoMimeType(MimeTypes.VIDEO_H264)
        .setAudioMimeType(MimeTypes.AUDIO_AAC)
        .addListener(object : Transformer.Listener {
            override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                Handler(Looper.getMainLooper()).post {
                    if (output.exists() && output.length() > 0L) {
                        onComplete("MP4 created successfully: ${output.length() / 1024} KB. These are original designed graphics, not AI-generated images.")
                    } else {
                        onComplete("Export reported completion, but the MP4 file is missing or empty.")
                    }
                }
            }
            override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
                Handler(Looper.getMainLooper()).post {
                    onComplete("MP4 export failed: ${exportException.message ?: "media encoder error"}")
                }
            }
        })
        .build()
    output.parentFile?.mkdirs()
    if (output.exists()) output.delete()
    transformer.start(composition, output.absolutePath)
}

private const val MAX_SOURCE_VIDEO_BYTES = 500L * 1024L * 1024L

private fun importIntoPrivateStorage(context: Context, uri: Uri): ImportedVideo {
    val resolver = context.contentResolver
    var declaredSize: Long? = null
    val name = resolver.query(
        uri,
        arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE),
        null,
        null,
        null
    )?.use { cursor ->
        if (cursor.moveToFirst()) {
            val sizeIndex = cursor.getColumnIndex(OpenableColumns.SIZE)
            if (sizeIndex >= 0 && !cursor.isNull(sizeIndex)) declaredSize = cursor.getLong(sizeIndex)
            val nameIndex = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            if (nameIndex >= 0 && !cursor.isNull(nameIndex)) cursor.getString(nameIndex) else null
        } else null
    } ?: "source-video"
    require(declaredSize == null || declaredSize!! <= MAX_SOURCE_VIDEO_BYTES) {
        "The selected video is larger than the 500 MB limit."
    }
    val safeName = name.substringAfterLast('/').replace(Regex("[^A-Za-z0-9._-]"), "_").take(100)
    val folder = File(context.filesDir, "projects/source").apply { mkdirs() }
    val destination = File(folder, System.currentTimeMillis().toString() + "_" + safeName)
    try {
        resolver.openInputStream(uri).use { input ->
            requireNotNull(input) { "Unable to open selected video." }.use { source ->
                destination.outputStream().use { output ->
                    val buffer = ByteArray(64 * 1024)
                    var total = 0L
                    while (true) {
                        val count = source.read(buffer)
                        if (count < 0) break
                        total += count
                        require(total <= MAX_SOURCE_VIDEO_BYTES) {
                            "The selected video is larger than the 500 MB limit."
                        }
                        output.write(buffer, 0, count)
                    }
                }
            }
        }
        require(destination.length() > 0L) { "The selected video is empty." }
        return ImportedVideo(destination, safeName)
    } catch (error: Throwable) {
        destination.delete()
        throw error
    }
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
    require(topic.length <= 200) { "Keep the video topic under 200 characters." }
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
    // Debug-only fixture injection lets the Android emulator test the real Compose button
    // without opening the system document picker. Release builds ignore this extra.
    val debugFixture = remember {
        if ((context.applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            (context as? ComponentActivity)?.intent
                ?.getStringExtra("com.slimani.aivideosfactory.TEST_VIDEO_PATH")
                ?.let(::File)
                ?.takeIf { it.exists() && it.length() > 0L }
                ?.let { ImportedVideo(it, "instrumentation-test.mp4") }
        } else null
    }
    var selected by remember { mutableStateOf<ImportedVideo?>(debugFixture) }
    var topic by remember { mutableStateOf("") }
    var message by remember { mutableStateOf("Choose a source video. It stays in this phone's private app storage.") }
    var facts by remember { mutableStateOf<VideoFacts?>(null) }
    var busy by remember { mutableStateOf(false) }
    var planPath by remember { mutableStateOf<String?>(null) }
    var narrationStatus by remember { mutableStateOf("English narration has not been created yet.") }
    var narrationText by remember { mutableStateOf<String?>(null) }
    var narrationAudioFile by remember { mutableStateOf<File?>(null) }
    var finalVideoFile by remember { mutableStateOf<File?>(null) }
    var exportStatus by remember { mutableStateOf("No MP4 has been exported yet.") }
    var exporting by remember { mutableStateOf(false) }
    val ttsReady = remember { mutableStateOf(false) }
    var tts by remember { mutableStateOf<TextToSpeech?>(null) }
    val skipVideoPreview = remember {
        (context as? ComponentActivity)?.intent
            ?.getBooleanExtra("com.slimani.aivideosfactory.SKIP_VIDEO_PREVIEW", false) == true
    }
    DisposableEffect(tts) {
        val engine = tts
        engine?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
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
            engine?.stop()
            engine?.shutdown()
        }
    }

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            busy = true
            scope.launch {
                runCatching {
                    withContext(Dispatchers.IO) {
                        val imported = importIntoPrivateStorage(context, uri)
                        imported to runCatching { readVideoFacts(imported.file) }.getOrNull()
                    }
                }
                    .onSuccess { (imported, videoFacts) ->
                        selected = imported
                        facts = videoFacts
                        planPath = null
                        narrationText = null
                        narrationAudioFile = null
                        finalVideoFile = null
                        exportStatus = "No MP4 has been exported yet."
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
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp),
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
                    if (!skipVideoPreview) {
                        AndroidView(
                            modifier = Modifier.fillMaxWidth().heightIn(min = 180.dp, max = 260.dp),
                            factory = { viewContext -> VideoView(viewContext).apply {
                                setMediaController(MediaController(viewContext).also { it.setAnchorView(this) })
                                setVideoPath(video.file.absolutePath)
                            } }
                        )
                    }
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
                    if (topic.trim().isBlank()) {
                        message = "Please enter the video's topic in the text box above, then tap Prepare production plan again."
                    } else {
                        busy = true
                        message = "Creating project folder..."
                        planPath = null
                        val trimmedTopic = topic.trim()
                        val currentFacts = facts ?: VideoFacts(0L, 0, 0, "unknown")
                        scope.launch {
                            try {
                                val saved = withContext(Dispatchers.IO) {
                                    require(video.file.exists() && video.file.length() > 0L) {
                                        "The imported source video is missing or empty. Please choose it again."
                                    }
                                    val jobsDirectory = File(context.filesDir, "projects/jobs")
                                    if (!jobsDirectory.exists() && !jobsDirectory.mkdirs()) {
                                        error("Android could not create the private project folder.")
                                    }
                                    saveProductionPlan(context, video, trimmedTopic, currentFacts).also {
                                        check(it.exists() && it.length() > 20L) {
                                            "The project file was not created correctly."
                                        }
                                    }
                                }
                                planPath = saved.absolutePath
                                facts = null
                                message = "SUCCESS: Production plan saved on this phone. File: ${saved.name}"
                            } catch (error: Throwable) {
                                android.util.Log.e("SlimaniFactory", "Production plan creation failed", error)
                                message = "ERROR: ${error.javaClass.simpleName}: ${error.message ?: "No error details"}. Please try again."
                            } finally {
                                busy = false
                            }
                        }
                    }
                },
                enabled = !busy,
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
                            if (tts == null) {
                                narrationStatus = "Starting the phone's English speech engine. The button will become ready when initialization finishes."
                                tts = TextToSpeech(context) { status ->
                                    ttsReady.value = status == TextToSpeech.SUCCESS
                                    if (status != TextToSpeech.SUCCESS) {
                                        narrationStatus = "Could not initialize the phone's speech engine. Check Android text-to-speech settings."
                                    } else {
                                        narrationStatus = "English speech engine ready. Tap the button again to create the voice-over."
                                    }
                                }
                                return@Button
                            }
                            val engine = tts ?: return@Button
                            runCatching {
                                withContext(Dispatchers.IO) {
                                    val folder = File(context.filesDir, "projects/jobs/narration").apply { mkdirs() }
                                    val base = "narration_" + System.currentTimeMillis()
                                    val textFile = File(folder, "$base.txt").apply { writeText(script) }
                                    val audioFile = File(folder, "$base.wav")
                                    textFile to audioFile
                                }
                            }.onSuccess { (_, audioFile) ->
                                val language = engine.setLanguage(Locale.UK)
                                if (language < TextToSpeech.LANG_AVAILABLE) {
                                    narrationStatus = "The phone's English text-to-speech voice is unavailable. Install an English voice in Android text-to-speech settings."
                                } else {
                                    narrationAudioFile = audioFile
                                    val result = engine.synthesizeToFile(script, Bundle(), audioFile, audioFile.name)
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
                    enabled = !busy,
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

                Button(
                    onClick = {
                        val audio = narrationAudioFile
                        if (audio == null || !audio.exists() || audio.length() == 0L) {
                            exportStatus = "Create the English voice-over first."
                        } else {
                            exporting = true
                            exportStatus = "Designing original scenes and exporting MP4..."
                            val output = File(File(context.filesDir, "projects/exports").apply { mkdirs() },
                                "slimani_video_${System.currentTimeMillis()}.mp4")
                            runCatching {
                                exportOriginalSlideVideo(context, topic, audio, output) { result ->
                                    exporting = false
                                    exportStatus = result
                                    if (output.exists() && output.length() > 0L && result.startsWith("MP4 created")) {
                                        finalVideoFile = output
                                    }
                                }
                            }.onFailure {
                                exporting = false
                                exportStatus = "Could not start MP4 export: ${it.message ?: "unknown error"}"
                            }
                        }
                    },
                    enabled = !busy && !exporting && narrationAudioFile?.exists() == true,
                    modifier = Modifier.fillMaxWidth()
                ) { Text(if (exporting) "Creating MP4..." else "Create original-scene MP4") }
                Text(exportStatus, style = MaterialTheme.typography.bodySmall)
                finalVideoFile?.let { video ->
                    Text("Final video saved privately on this phone: ${video.length() / 1024} KB")
                    AndroidView(
                        modifier = Modifier.fillMaxWidth().heightIn(min = 180.dp, max = 260.dp),
                        factory = { viewContext -> VideoView(viewContext).apply {
                            setMediaController(MediaController(viewContext).also { it.setAnchorView(this) })
                            setVideoPath(video.absolutePath)
                        } }
                    )
                    val saveVideoPicker = rememberLauncherForActivityResult(
                        ActivityResultContracts.CreateDocument("video/mp4")
                    ) { destination ->
                        if (destination != null) {
                            runCatching {
                                context.contentResolver.openOutputStream(destination)?.use { output ->
                                    video.inputStream().use { input -> input.copyTo(output) }
                                } ?: error("Could not open the selected destination.")
                            }.onSuccess {
                                exportStatus = "MP4 copied to the location you selected."
                            }.onFailure {
                                exportStatus = "Download failed: ${it.message ?: "unknown error"}"
                            }
                        }
                    }
                    Button(onClick = { saveVideoPicker.launch("slimani-video.mp4") }, modifier = Modifier.fillMaxWidth()) {
                        Text("Save MP4 to phone")
                    }
                }
                Text("First offline export uses original graphic title cards and your English phone voice. It does not yet generate AI images or cinematic motion. The uploaded source video is never placed in this MP4.", style = MaterialTheme.typography.bodySmall)
                narrationText?.let { script ->
                    Text("English narration script", style = MaterialTheme.typography.titleSmall)
                    Text(script, style = MaterialTheme.typography.bodySmall)
                }
                Text("This is a template-based English script spoken by your phone's installed text-to-speech engine. It is not AI-written narration, AI image generation or a finished MP4. The original source video is not included in the final output.", style = MaterialTheme.typography.bodySmall)
            }
        }
    }
}
