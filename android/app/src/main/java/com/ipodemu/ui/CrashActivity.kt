package com.ipodemu.ui

import android.app.Activity
import android.app.ActivityManager
import android.app.Application
import android.content.Context
import android.content.Intent
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/**
 * "FLACie hit an error", with a way back home: the web's error page, for the phone (parity list). It runs in a process of its own (":crash"), started by the
 * one that is going down; Android still gets the crash as before. Plain views on purpose: nothing of the app that just failed is needed to draw it.
 */
class CrashActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val d = resources.displayMetrics.density
        fun dp(n: Int) = (n * d).toInt()
        val ground = 0xFF17140F.toInt(); val ink = 0xFFF4EFE6.toInt()
        window.statusBarColor = ground; window.navigationBarColor = ground
        setContentView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER; setBackgroundColor(ground); setPadding(dp(24), dp(24), dp(24), dp(24))
            addView(TextView(context).apply { text = "FLACie hit an error."; textSize = 28f; typeface = face(com.ipodemu.R.font.instrument_serif_regular, Typeface.SERIF); setTextColor(ink); gravity = Gravity.CENTER })
            addView(TextView(context).apply { text = "Your music and playlists are safe."; textSize = 15f; typeface = face(com.ipodemu.R.font.archivo_variable, Typeface.DEFAULT); setTextColor(0xFFB8AFA0.toInt()); gravity = Gravity.CENTER; setPadding(0, dp(8), 0, dp(24)) })
            addView(Button(context).apply {
                text = "Go back home"; isAllCaps = false; typeface = face(com.ipodemu.R.font.archivo_variable, Typeface.DEFAULT); textSize = 16f; setTextColor(0xFF1A1208.toInt()); minHeight = dp(52); setPadding(dp(24), 0, dp(24), 0); stateListAnimator = null
                background = GradientDrawable().apply { cornerRadius = 14 * d; setColor(0xFFEC7A4E.toInt()) }
                setOnClickListener {
                    startActivity(Intent(this@CrashActivity, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)); finish()
                }
            }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, dp(52)))
        })
    }

    private fun face(id: Int, old: Typeface): Typeface = try { androidx.core.content.res.ResourcesCompat.getFont(this, id) ?: old } catch (_: Exception) { old }

    companion object {
        fun isItsProcess(): Boolean = android.os.Build.VERSION.SDK_INT >= 28 && Application.getProcessName().endsWith(":crash")

        /** Shows the page when the app goes down while it is on the screen (never over another app), then lets Android finish as it always did. */
        fun watch(app: Context) {
            if (android.os.Build.VERSION.SDK_INT < 28) return   // the process can't be told apart there, and the page must not start the app's own work again
            val before = Thread.getDefaultUncaughtExceptionHandler()
            Thread.setDefaultUncaughtExceptionHandler { t, e ->
                try {
                    val me = ActivityManager.RunningAppProcessInfo().also { ActivityManager.getMyMemoryState(it) }
                    if (me.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND)
                        app.startActivity(Intent(app, CrashActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
                } catch (_: Throwable) { }
                before?.uncaughtException(t, e)
            }
        }
    }
}
