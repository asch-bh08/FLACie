package com.ipodemu.theme

import android.graphics.Typeface
import androidx.core.content.res.ResourcesCompat
import com.ipodemu.R
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/** 3v0: the phone's iPods write in the same faces as the web's, never in Android's own. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class IpodFacesTest {
    private val ctx get() = RuntimeEnvironment.getApplication()
    private fun font(id: Int): Typeface = ResourcesCompat.getFont(ctx, id).also { assertNotNull(it) }!!

    @Test fun videoIpodsUseSourceSans() {
        Gfx.useFaces(ctx, Family.VIDEO)
        assertEquals(listOf(R.font.ipod_myriad_regular, R.font.ipod_myriad_semibold, R.font.ipod_myriad_bold).map(::font), listOf(Gfx.SANS, Gfx.SANS_MED, Gfx.SANS_BOLD))
    }

    @Test fun nanosAndClassicsUseHelveticasTwin() {
        Gfx.useFaces(ctx, Family.NANO)
        assertEquals(listOf(R.font.ipod_helvetica_regular, R.font.ipod_helvetica_bold, R.font.ipod_helvetica_bold).map(::font), listOf(Gfx.SANS, Gfx.SANS_MED, Gfx.SANS_BOLD))
    }

    @Test fun blackAndWhiteScreensUseChicago() {
        Gfx.useFaces(ctx, Family.MONO)
        assertEquals(font(R.font.ipod_chicago), Gfx.MONO_BOLD)
    }
}
