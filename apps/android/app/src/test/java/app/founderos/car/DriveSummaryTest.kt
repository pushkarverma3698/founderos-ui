package app.founderos.car

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class DriveSummaryTest {
    private val app: Application = ApplicationProvider.getApplicationContext()

    @Test fun onlyADisconnectThatClosedAnOpenDriveSpeaks() {
        assertTrue(DriveSummary.shouldSpeak(true, "d1", null))
        assertFalse(DriveSummary.shouldSpeak(false, "d2", "d1"))
        assertFalse(DriveSummary.shouldSpeak(true, "d1", "d1"))
    }

    @Test fun aSecondDisconnectDoesNotSpeakItAgain() {
        Settings.setBffUrl(app, "http://127.0.0.1:9")
        val sys = shadowOf(app)
        DriveBriefSpeaker.onDriveEnd(app, "drive-1", closedOpenDrive = true)
        val first = sys.nextStartedService
        assertNotNull(first)
        assertEquals(DriveBriefSpeaker.ACTION_SUMMARY, first.action)
        assertEquals("drive-1", first.getStringExtra(DriveBriefSpeaker.EXTRA_DRIVE))
        // The same drive again (a repeated event), and the next disconnect with nothing open (a new id each time).
        DriveBriefSpeaker.onDriveEnd(app, "drive-1", closedOpenDrive = true)
        DriveBriefSpeaker.onDriveEnd(app, "drive-2", closedOpenDrive = false)
        assertNull(sys.nextStartedService)
    }

    @Test fun anUnconfiguredAppSaysNothing() {
        DriveBriefSpeaker.onDriveEnd(app, "drive-9", closedOpenDrive = true)
        assertNull(shadowOf(app).nextStartedService)
    }
}
