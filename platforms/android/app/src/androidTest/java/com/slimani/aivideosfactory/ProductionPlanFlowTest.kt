package com.slimani.aivideosfactory

import android.content.Intent
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.Until
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.json.JSONObject
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

@RunWith(AndroidJUnit4::class)
class ProductionPlanFlowTest {
    @Test
    fun prepareProductionPlan_createsJsonAndShowsSuccess() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val context = instrumentation.targetContext
        val fixture = File(context.cacheDir, "ui-test-source.mp4").apply {
            writeBytes(byteArrayOf(0, 0, 0, 24, 102, 116, 121, 112, 109, 112, 52, 50))
        }
        val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)!!
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TASK or Intent.FLAG_ACTIVITY_NEW_TASK)
            .putExtra("com.slimani.aivideosfactory.TEST_VIDEO_PATH", fixture.absolutePath)
            .putExtra("com.slimani.aivideosfactory.SKIP_VIDEO_PREVIEW", true)
        // startActivitySync waits for the Activity to be created/resumed instead of
        // racing the first Compose composition on slower software-rendered emulators.
        instrumentation.startActivitySync(launch)

        val device = UiDevice.getInstance(instrumentation)
        // The first Compose frame can take considerably longer on GitHub's TCG emulator.
        assertTrue(
            "App did not display its video selection screen within 60 seconds",
            device.wait(Until.hasObject(By.text("Choose video")), 60_000)
        )
        val topic = device.findObject(By.clazz("android.widget.EditText"))
        assertTrue("Topic input is missing", topic != null)
        topic.setText("Automated production plan test")

        val prepare = device.findObject(By.text("Prepare production plan"))
        assertTrue("Prepare button is missing", prepare != null)
        prepare.click()

        assertTrue(
            "The app did not show a successful plan creation message",
            device.wait(Until.hasObject(By.textContains("SUCCESS: Production plan saved")), 10_000)
        )

        val jobs = File(context.filesDir, "projects/jobs")
        val plan = jobs.listFiles()?.filter { it.extension == "json" }
            ?.maxByOrNull { it.lastModified() }
        assertTrue("No production plan JSON was created", plan != null && plan.length() > 20)

        val json = JSONObject(plan!!.readText())
        assertTrue("Topic was not saved in the project plan", json.getString("topic") == "Automated production plan test")
        assertFalse("Source video must not be included in the final render", json.getBoolean("sourceVideoUsedForFinalRender"))
    }
}
