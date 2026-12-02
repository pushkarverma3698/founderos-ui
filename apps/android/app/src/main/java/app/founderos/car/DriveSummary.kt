package app.founderos.car

/** When the "what was decided on this drive" sentence may be said. Pure, so the once-per-trip rule is unit-tested. */
object DriveSummary {
    /** Only a disconnect that closed an open drive speaks, and never a drive whose sentence was already started. */
    fun shouldSpeak(closedOpenDrive: Boolean, driveId: String, lastSpoken: String?): Boolean = closedOpenDrive && driveId != lastSpoken
}
