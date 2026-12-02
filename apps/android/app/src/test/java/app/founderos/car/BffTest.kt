package app.founderos.car

import org.junit.Assert.assertEquals
import org.junit.Test

class BffTest {
    @Test fun aBodilessPostStillSendsJson() = assertEquals("{}", Bff.bodyOf(null))
    @Test fun aGivenBodyIsSentAsIs() = assertEquals("""{"text":"Hosted"}""", Bff.bodyOf("""{"text":"Hosted"}"""))
}
