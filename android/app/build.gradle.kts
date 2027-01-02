import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}
android {
    namespace = "com.ipodemu"
    compileSdk = 34
    defaultConfig {
        // FLACie's own id (FLACie Retro is app.flacie.retro). The code keeps its com.ipodemu packages: the iPod engine's native bridge is bound to them
        applicationId = "app.flacie"
        minSdk = 30
        targetSdk = 33
        versionCode = 310
        versionName = "1.0 b149.126"
        // on-device tests (src/androidTest): a stand-in car browses the playback service the way Android Auto does
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            // debug key so the release build installs over the debug one on the test device; swap for a real key to publish
            signingConfig = signingConfigs.getByName("debug")
            // -Ptrial: a copy with its own id for speed tests on a real phone: never over an installed FLACie, its own data (4p8)
            if (project.hasProperty("trial")) { applicationIdSuffix = ".trial"; versionNameSuffix = " trial" }
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    buildFeatures { compose = true; buildConfig = true }
    composeOptions { kotlinCompilerExtensionVersion = "1.5.14" }
    // tables of an encryption method FLACie never uses (they come with the NAS library): 1.2 MB off every download
    packaging { resources.excludes += "org/bouncycastle/pqc/**" }
    // the phone fit check (3g6) draws the real screens in plain unit tests (Robolectric), so it needs the app's resources there
    // (a failed test says why in the log, its cause too: GitHub keeps no report)
    testOptions { unitTests { isIncludeAndroidResources = true; all { it.testLogging { exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL; showCauses = true; if (System.getenv("CI") != null) events("started", "failed") /* a run that hangs names its test */ }; HungTest.watch(it) } } }
}
// One test that never ends stopped the whole run after 30 minutes, without a reason (run 53208887508). Now it fails by its own name after five, with where it hung (the whole
// picture: build/hung-test.txt). The tests share one process, so the ones after it are not run.
object HungTest {
    private const val MINUTES = 5L
    fun watch(task: Test) {
        val clock = Executors.newSingleThreadScheduledExecutor { r -> Thread(r, "hung tests").apply { isDaemon = true } }
        val running = ConcurrentHashMap<String, ScheduledFuture<*>>()
        val report = task.project.layout.buildDirectory.file("hung-test.txt").get().asFile
        task.addTestListener(object : TestListener {
            override fun beforeSuite(suite: TestDescriptor) {}
            override fun afterSuite(suite: TestDescriptor, result: TestResult) { if (suite.parent == null) clock.shutdownNow() }
            override fun beforeTest(test: TestDescriptor) { val n = "${test.className} > ${test.name}"; running[n] = clock.schedule({ stop(n, report) }, MINUTES, TimeUnit.MINUTES) }
            override fun afterTest(test: TestDescriptor, result: TestResult) { running.remove("${test.className} > ${test.name}")?.cancel(false) }
        })
    }
    private fun tool(vararg words: String): String {
        val exe = File(System.getProperty("java.home"), "bin/" + words[0]).path
        return ProcessBuilder(listOf(exe) + words.drop(1)).redirectErrorStream(true).start().inputStream.bufferedReader().readText()
    }
    private fun stop(test: String, report: File) {
        val mine = ProcessHandle.current().descendants().map { it.pid() }.toList()
        val pids = tool("jps", "-lm").lines().filter { "Gradle Test Executor" in it }.map { it.substringBefore(' ').toLong() }.filter { it in mine }
        for (pid in pids) {
            val dump = tool("jstack", "$pid") + "\n==== 3 s later\n" + run { Thread.sleep(3000); tool("jstack", "$pid") }
            report.parentFile.mkdirs(); report.writeText("$test\n$dump")
            val threads = dump.split(Regex("\\r?\\n\\r?\\n"))
            val at = (threads.firstOrNull { it.trim().startsWith("\"SDK ") } ?: threads.firstOrNull { it.trim().startsWith("\"Test worker\"") } ?: "").lines().filter { it.trim().startsWith("at ") }
            println("\n$test FAILED\n    it did not end within $MINUTES minutes and was stopped; it was here:\n" + at.take(45).joinToString("\n") { "        " + it.trim() } + "\n")
            ProcessHandle.of(pid).ifPresent { it.destroyForcibly() }
        }
    }
}
// Retro (FLACie's iPods, the desk and the listening scenes: ui/RetroActivity.kt) is FLACie.Retro built for the browser: ipodsync/src/FLACie.RetroWasm,
// published with the .NET SDK and packaged as assets/retro. Rebuilt only when its sources change. -PskipRetro leaves it out (the Retro screen then stays empty).
val ipodsync = rootProject.projectDir.resolve("../ipodsync/src")
val retroPublish = layout.buildDirectory.dir("retro-publish")
val retroAssets = layout.buildDirectory.dir("retro-assets")
val retroWasmPublish by tasks.registering(Exec::class) {
    val sources = listOf("FLACie.RetroWasm", "FLACie.Retro", "FLACie.Core").map { fileTree(ipodsync.resolve(it)) { exclude("bin/**", "obj/**") } } +
        fileTree(ipodsync.resolve("FLACie.Server/wwwroot"))
    inputs.files(sources)
    outputs.dir(retroPublish)
    onlyIf { !project.hasProperty("skipRetro") }
    doFirst { delete(retroPublish) }
    commandLine("dotnet", "publish", ipodsync.resolve("FLACie.RetroWasm/FLACie.RetroWasm.csproj").path, "-c", "Release", "-o", retroPublish.get().asFile.path, "--nologo", "-v", "q")
}
val retroWasm by tasks.registering(Sync::class) {
    dependsOn(retroWasmPublish)
    from(retroPublish.map { it.dir("wwwroot") })
    // the APK leaves out asset folders whose names start with "_": the runtime's goes in as "framework" (RetroFiles maps it back)
    eachFile { path = path.replaceFirst(Regex("^_framework/"), "framework/") }
    includeEmptyDirs = false
    into(retroAssets.map { it.dir("retro") })
}
android.sourceSets.getByName("main").assets.srcDir(retroAssets)
tasks.named("preBuild") { dependsOn(retroWasm) }

// FLACie's licence, the third-party notices with the full texts they point to, and the privacy notice: copied from the top of the repository into
// assets/legal for Settings > About > Licences and Privacy (LegalUi.kt). The APK carried none of them before the legal check (31 Oct).
val legalAssets = layout.buildDirectory.dir("legal-assets")
val legalFiles by tasks.registering(Sync::class) {
    val top = rootProject.projectDir.resolve("..")
    from(top.resolve("THIRD-PARTY-NOTICES.md"))
    from(top.resolve("PRIVACY.md"))
    from(top.resolve("LICENSE")) { rename { "LICENSE.txt" } }
    from(top.resolve("licenses")) { into("licenses") }
    into(legalAssets.map { it.dir("legal") })
}
android.sourceSets.getByName("main").assets.srcDir(legalAssets)
tasks.named("preBuild") { dependsOn(legalFiles) }

dependencies {
    // WebSocket for Jellyfin remote control (Connect) and SyncPlay (Jams)
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("androidx.core:core-ktx:1.20.0")
    implementation("androidx.media3:media3-exoplayer:1.4.1")
    // lower-bitrate (HLS) streams of Jellyfin songs for weak connections
    implementation("androidx.media3:media3-exoplayer-hls:1.4.1")
    implementation("androidx.media3:media3-datasource-okhttp:1.4.1")   // a song takes the connection that stands ready (4q1)
    implementation("androidx.media3:media3-session:1.4.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.11.0")
    implementation(platform("androidx.compose:compose-bom:2024.09.03"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.animation:animation")
    implementation("androidx.activity:activity-compose:1.9.0")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.2")
    implementation("androidx.palette:palette-ktx:1.1.0")
    // hands Android the profile in src/main/baseline-prof.txt when the app doesn't come from a store. 1.3.1 did nothing on Android 15 and later (24 Dec, 4i2)
    implementation("androidx.profileinstaller:profileinstaller:1.4.1")
    // SMB/CIFS network-share browsing for the NAS source (pure-Java SMB2/3 client, no native code).
    implementation("eu.agno3.jcifs:jcifs-ng:2.1.10")
    testImplementation("junit:junit:4.13.2")
    testImplementation("com.squareup.okhttp3:mockwebserver:4.12.0")
    // the phone fit check (owner, 20 Dec, 3g6): every page drawn at every phone size on every build, no emulator
    testImplementation("org.robolectric:robolectric:4.18.1")
    testImplementation(platform("androidx.compose:compose-bom:2024.09.03"))
    testImplementation("androidx.compose.ui:ui-test-junit4")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
    testImplementation("org.json:json:20231013")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.11.0")
    androidTestImplementation("androidx.test:runner:1.6.2")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
}
