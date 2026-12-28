package com.ipodemu

/** The real app, as Robolectric starts it for every test (it looks for "Test" before the app's own name).
 *  Android's AppOpsManager is loaded here, on the test's own thread, before the app begins its work in the background. First loaded by that work while the next test was being set up,
 *  its loading failed once and for good, and 86 tests after it failed with "Some resetters failed" (27 Dec, on GitHub only). */
class TestApp : App() {
    companion object { init { Class.forName("android.app.AppOpsManager") } }
}
