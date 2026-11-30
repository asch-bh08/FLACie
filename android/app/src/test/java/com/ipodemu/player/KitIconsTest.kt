package com.ipodemu.player

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** ONE APP (owner, 30 Nov: the shuffle icon was drawn three different ways): every phone glyph is the web's icon, unless the web has none. */
class KitIconsTest {
    @Test fun every_glyph_is_a_shared_icon_or_marked_phone_only() {
        for (g in Glyph.entries) {
            val name = KitIconDraw.name[g]
            assertTrue("$g has no shared icon and is not marked phone-only", name != null || g in KitIconDraw.PHONE_ONLY)
            if (name != null) assertTrue("$g maps to \"$name\", which design/icons.json does not have", KitIcons.all.containsKey(name))
        }
    }

    @Test fun phone_only_glyphs_have_no_shared_icon_to_use() {
        for (g in KitIconDraw.PHONE_ONLY) assertEquals("$g is phone-only but mapped", null, KitIconDraw.name[g])
    }

    @Test fun the_shuffle_is_the_webs_drawing() {
        assertEquals(listOf("M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5"), KitIcons.all.getValue("shuffle").paths)
    }
}
