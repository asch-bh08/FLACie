package com.ipodemu.player

/** Trial only, never landed: leaves out one thing Home draws, by `setprop debug.flacie.ab <bits>`, to weigh it. */
object Ab {
    val bits: Int = try { Runtime.getRuntime().exec(arrayOf("getprop", "debug.flacie.ab")).inputStream.bufferedReader().readText().trim().toIntOrNull() ?: 0 } catch (_: Exception) { 0 }
    fun off(b: Int) = bits and b != 0
}
