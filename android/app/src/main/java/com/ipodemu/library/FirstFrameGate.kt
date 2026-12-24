package com.ipodemu.library

/**
 * The first frame waits for Home's covers (owner, 9 Nov: "…"): the screen is held while the covers the disk has
 * are decoded into memory, never longer than [capMs]. For [SYNC_MS] after start a cover still missing from memory is decoded on the spot from the disk
 * rather than drawn as a placeholder first; later (scrolling) it loads in the background as before, so lists stay smooth.
 */
class FirstFrameGate(private val startMs: Long, private val capMs: Long = CAP_MS) {
    private val pending = java.util.concurrent.atomic.AtomicInteger(0)
    fun began() { pending.incrementAndGet() }
    fun ended() { pending.decrementAndGet() }
    fun ready(nowMs: Long): Boolean = pending.get() <= 0 || nowMs - startMs >= capMs
    fun decodeNow(nowMs: Long): Boolean = nowMs - startMs < SYNC_MS

    companion object { const val CAP_MS = 400L; const val SYNC_MS = 3_000L }
}

/**
 * [size] pieces of work done in order by a few threads that each take the next one. Every thread that joins holds something back ([onHold]) and lets it go ([onRelease],
 * once) when it is past the first [held] pieces: with all of them past, those are done, while the rest goes on (4i2).
 */
class InTurn(private val size: Int, private val held: Int, private val onHold: () -> Unit, private val onRelease: () -> Unit) {
    private val next = java.util.concurrent.atomic.AtomicInteger()

    /** Called before the thread starts, so nothing slips through before it does. */
    fun join(): Turn { onHold(); return Turn() }

    inner class Turn {
        fun run(work: (Int) -> Unit) {
            var holding = true
            fun release() { if (holding) { holding = false; onRelease() } }
            try {
                while (true) {
                    val i = next.getAndIncrement()
                    if (i >= held) release()
                    if (i >= size) return
                    try { work(i) } catch (_: Exception) { }
                }
            } finally { release() }
        }
    }
}
