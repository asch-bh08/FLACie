package com.ipodemu.library

import org.json.JSONArray
import org.json.JSONObject

/** Whether what this phone would save is what the account holds already, so that nothing has to be sent (4q2). */
object AccountCopy {
    /** When it was written, by which version, and the token of the device that wrote it say nothing about what is in it. */
    private val aside = setOf("updated", "v", "account")
    /** Kept as sets here: their order means nothing. */
    private val loose = setOf("deleted", "hidden", "oldLooks")

    fun same(a: JSONObject, b: JSONObject): Boolean {
        fun who(o: JSONObject) = o.optJSONObject("account")?.let { it.optString("server") to it.optString("userId") }
        if (who(a) != who(b)) return false
        val keys = keys(a) + keys(b) - aside
        return keys.all { k -> val x = a.opt(k); val y = b.opt(k)
            if (k in loose && x is JSONArray && y is JSONArray) set(x) == set(y) else alike(x, y) }
    }

    private fun keys(o: JSONObject) = o.keys().asSequence().toSet()
    private fun set(a: JSONArray) = List(a.length()) { a.opt(it)?.toString() }.toSet()

    // (a number read from text is an Int where the one put in here is a Long)
    private fun alike(x: Any?, y: Any?): Boolean = when {
        x is JSONObject && y is JSONObject -> keys(x).let { it == keys(y) && it.all { k -> alike(x.opt(k), y.opt(k)) } }
        x is JSONArray && y is JSONArray -> x.length() == y.length() && (0 until x.length()).all { alike(x.opt(it), y.opt(it)) }
        x is Number && y is Number -> if (x is Double || x is Float || y is Double || y is Float) x.toDouble() == y.toDouble() else x.toLong() == y.toLong()
        else -> x == y
    }
}
