package app.founderos.car

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Fake connect and disconnect events, with invented coordinates. */
class DriveEventsTest {
    private val car = "AA:BB:CC:DD:EE:FF"
    private val other = "11:22:33:44:55:66"
    private val home = Loc(1.5, 2.5)
    private val spot = Loc(12.34567, 98.76543)
    private var n = 0
    private fun id() = "d${++n}"

    @Test fun onlyTheSystemAclActionsMakeACarEvent() {
        assertEquals(true, DriveEvents.carEventFrom("android.bluetooth.device.action.ACL_CONNECTED"))
        assertEquals(false, DriveEvents.carEventFrom("android.bluetooth.device.action.ACL_DISCONNECTED"))
        assertNull(DriveEvents.carEventFrom("com.evil.FAKE_CONNECT"))
        assertNull(DriveEvents.carEventFrom("android.intent.action.BOOT_COMPLETED"))
        assertNull(DriveEvents.carEventFrom(""))
        assertNull(DriveEvents.carEventFrom(null))
    }

    @Test fun connectStartsADriveAndPostsItOpen() {
        val s = DriveEvents.reduce(null, car, car, true, 1_000, home, ::id)
        assertEquals(Drive("d1", 1_000, home), s.open)
        assertEquals(s.open, s.post)
        assertFalse(s.post!!.finished)
    }

    @Test fun disconnectFinishesThePostedDriveWithTheParkSpot() {
        val open = DriveEvents.reduce(null, car, car, true, 1_000, home, ::id).open
        val s = DriveEvents.reduce(open, car, car, false, 61_000, spot, ::id)
        assertNull(s.open)
        assertEquals(Drive(open!!.id, 1_000, home, 61_000, spot), s.post)
        assertTrue(s.post!!.finished)
    }

    @Test fun otherDevicesAndNoCarPickedChangeNothing() {
        val open = Drive("x", 1, null)
        assertEquals(Step(open, null), DriveEvents.reduce(open, car, other, false, 5, spot, ::id))
        assertEquals(Step(null, null), DriveEvents.reduce(null, car, other, true, 5, spot, ::id))
        assertEquals(Step(null, null), DriveEvents.reduce(null, null, car, true, 5, spot, ::id))
    }

    @Test fun addressCaseDoesNotMatter() {
        assertTrue(DriveEvents.reduce(null, car.lowercase(), car, true, 1, null, ::id).post != null)
    }

    @Test fun deniedLocationStoresTheTimesWithoutAPlace() {
        val open = DriveEvents.reduce(null, car, car, true, 1_000, null, ::id).open
        val done = DriveEvents.reduce(open, car, car, false, 9_000, null, ::id).post!!
        assertEquals(1_000L, done.startedAt)
        assertEquals(9_000L, done.endedAt)
        assertNull(done.start)
        assertNull(done.end)
        assertFalse(done.fields().containsKey("start") || done.fields().containsKey("end"))
    }

    @Test fun aSecondConnectKeepsTheFirstStart() {
        val open = DriveEvents.reduce(null, car, car, true, 1_000, home, ::id).open
        assertEquals(Step(open, null), DriveEvents.reduce(open, car, car, true, 2_000, spot, ::id))
    }

    @Test fun aDisconnectWithNoOpenDriveStillRecordsThePark() {
        val s = DriveEvents.reduce(null, car, car, false, 7_000, spot, ::id)
        assertNull(s.open)
        assertEquals(spot, s.post!!.end)
        assertEquals(7_000L, s.post!!.endedAt)
    }

    @Test fun encodeRoundTrips() {
        val d = Drive("abc", 1_000, home, 61_000, spot)
        assertEquals(d, Drive.decode(d.encode()))
        val bare = Drive("abc", 1_000, null)
        assertEquals(bare, Drive.decode(bare.encode()))
        assertNull(Drive.decode("garbage"))
    }

    @Test fun fieldsUseIsoTimesAndOnlyKnownPlaces() {
        val f = Drive("abc", 0, home, 3_600_000, null).fields()
        assertEquals("1970-01-01T00:00:00Z", f["startedAt"])
        assertEquals("1970-01-01T01:00:00Z", f["endedAt"])
        assertEquals(mapOf("lat" to 1.5, "lng" to 2.5), f["start"])
        assertFalse(f.containsKey("end"))
    }

    @Test fun freshEnoughRejectsStaleAndFutureFixes() {
        val now = 10_000_000L
        assertTrue(DriveEvents.freshEnough(now - 1_000, now))
        assertTrue(DriveEvents.freshEnough(now - 600_000, now))
        assertFalse(DriveEvents.freshEnough(now - 600_001, now))
        assertFalse(DriveEvents.freshEnough(now - 3 * 3_600_000, now))
        assertFalse(DriveEvents.freshEnough(now + 1, now))
        assertTrue(DriveEvents.freshEnough(now - 5_000, now, maxAgeMs = 5_000))
        assertFalse(DriveEvents.freshEnough(now - 5_001, now, maxAgeMs = 5_000))
    }
}
