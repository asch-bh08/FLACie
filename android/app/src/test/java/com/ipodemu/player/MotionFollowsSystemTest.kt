package com.ipodemu.player

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Animations play only when the app's own switch is on AND the phone's "Remove animations" (animator duration scale 0) is off: the 1.0 bar says
 *  reduced motion is respected, and on Android that setting is where people ask for it. */
class MotionFollowsSystemTest {
    @Test fun on_when_both_allow() = assertTrue(Tweaks.motionOn(appSwitch = true, systemScale = 1f))
    @Test fun a_slower_system_scale_still_animates() = assertTrue(Tweaks.motionOn(appSwitch = true, systemScale = .5f))
    @Test fun off_when_the_phone_removes_animations() = assertFalse(Tweaks.motionOn(appSwitch = true, systemScale = 0f))
    @Test fun off_when_the_app_switch_is_off() = assertFalse(Tweaks.motionOn(appSwitch = false, systemScale = 1f))

    // battery saver (owner, 18 Dec, at 23% on the Fold: "where's the animations when switchimg pages"): the moves you cause (pages, menus, buttons)
    // stay; only what moves by itself all the time (the breathing sleeve, the swaying rows) rests
    @Test fun battery_saver_keeps_the_moves() = assertTrue(Tweaks.motionOn(appSwitch = true, systemScale = 1f, powerSave = true))
    @Test fun battery_saver_rests_what_moves_by_itself() = assertFalse(Tweaks.ambientOn(motion = true, powerSave = true))
    @Test fun ambient_without_battery_saver() = assertTrue(Tweaks.ambientOn(motion = true, powerSave = false))
    @Test fun no_ambient_with_animations_off() = assertFalse(Tweaks.ambientOn(motion = false, powerSave = false))
}
