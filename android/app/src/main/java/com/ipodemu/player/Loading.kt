package com.ipodemu.player

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Loads something off the main thread for a page that can ask for the next thing before this one is in (another chart, the next letter of a search).
 * A load that was replaced ends quietly: caught as an ordinary failure, it wrote "couldn't load" over the one that took its place (22 Dec, 3v2).
 */
internal suspend fun <T> loading(work: suspend () -> T): Result<T> =
    try { Result.success(withContext(Dispatchers.IO) { work() }) } catch (e: CancellationException) { throw e } catch (e: Exception) { Result.failure(e) }
