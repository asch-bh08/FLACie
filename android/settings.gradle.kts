// On GitHub's machines Google's copy of Maven Central is asked first: every new branch starts without a store of libraries and fetched all of them at once,
// and Maven Central answered "429 Too Many Requests" (23 Dec: a scroll bench never got built). What the copy lacks still comes from Maven Central.
pluginManagement { repositories {
    google()
    if (System.getenv("GITHUB_ACTIONS") != null) maven("https://maven-central.storage-download.googleapis.com/maven2/")
    mavenCentral(); gradlePluginPortal()
} }
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        if (System.getenv("GITHUB_ACTIONS") != null) maven("https://maven-central.storage-download.googleapis.com/maven2/")
        mavenCentral()
    }
}
rootProject.name = "ipodemu"
include(":app")
include(":autosim")
