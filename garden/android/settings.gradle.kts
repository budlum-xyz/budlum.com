// Maven Central turns away a machine that shares its address with too many
// others, and a runner does. Google keeps a copy of it, which is asked first.
// Where a file comes from changes nothing: every one is checked by checksum.
pluginManagement {
    repositories {
        google()
        maven("https://maven-central.storage-download.googleapis.com/maven2/")
        mavenCentral()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        maven("https://maven-central.storage-download.googleapis.com/maven2/")
        mavenCentral()
    }
}

rootProject.name = "budlum-garden"
include(":app")
