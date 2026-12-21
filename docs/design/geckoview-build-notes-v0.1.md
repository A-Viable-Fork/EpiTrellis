---
Type: reference
Purpose: "How GeckoView is distributed, what linking it into an APK without Gradle would take, how a built-in extension messages the app, and GeckoView's Android floor and licence, read on 2026-12-16 as reference for the embedded-browser way into the Android app; it recommends nothing."
Depends on: []
Depended on by: [docs/corpus-index.md]
---

# GeckoView Build: Reference Notes

v0.1 · 16 December 2026 · reference only; no design recommendation

These notes answer four questions behind the second way into the Android app,
where the app embeds GeckoView (Mozilla's Android browser engine, packaged as a
library) and ships a built-in extension that messages the app. The questions
came from queue job ef22 in the coordination ledger, raised by the revised
Android addendum recorded in `docs/design/firefox-host-proposals-v0.1.md`
(EpiTrellis pull request 20), which left embedding GeckoView without Gradle as
an open build question. Each answer carries a mark: **read** (the page or file
was opened on the date given, with its address), **secondary** (a page that
reports on the platform rather than the platform's own page or code),
**inferred** (a reading of read text, with the step named), or **unknown**.
Where the fetch tool served a stored copy, the copy's own date is given too.

**Corrected, 2026-12-21, by Claude Duet B (queue job ef22f),** after Duet A's
check (queue job ef22v): the web-extensions page quoted as the check read it,
bug 1759727's figures dated from its log, and the build script's dx fallback
named. The earlier wording is in this file's history.

**Corrected again, 2026-12-21, by Claude Duet B (queue job ef22g),** after Duet
A's check ef22fv: the GeckoView AAR sizes are now dated separately, the AAR size to
the 2022-03-10 fetch log and the unpacked sizes to the 2022-03-04 build in the same
comment. Reading the comment again showed the two come from different AARs (the
fetched arm64 nightly and a locally listed default omni AAR), which the entry now
says.

No GeckoView artifact was downloaded for these notes. This session's network
could not reach Mozilla's Maven repository (maven.mozilla.org refused the
connection), so every figure about the current artifacts comes from pages that
describe them, and their current sizes are unknown.

## 1. How GeckoView is distributed

- **Maven, three channels.** Read 2026-12-16, "Getting Started with GeckoView"
  (https://firefox-source-docs.mozilla.org/_sources/mobile/android/geckoview/consumer/geckoview-quick-start.rst.txt,
  stored copy, date unknown): the repository is `https://maven.mozilla.org/maven2/`
  and the dependency is
  `org.mozilla.geckoview:geckoview-${geckoviewChannel}:${geckoviewVersion}`, with
  Stable, Beta and Nightly channels. "As GeckoView uses some Java 17 APIs, it
  requires these compatibility flags", meaning source and target compatibility
  17. Read 2026-12-16, wiki.mozilla.org "Mobile/GeckoView", last edited
  2026-04-13, stored copy 2026-12-08 (https://wiki.mozilla.org/Mobile/GeckoView):
  "Mozilla provides a GeckoView package and a Maven Repo"; supported CPUs are
  32-bit ARMv7-A, 64-bit ARMv8-A, 32-bit x86 and x86_64.
- **What an AAR holds.** Read 2026-12-16, Android developers, "Create an Android
  library", section "Anatomy of an AAR file"
  (https://developer.android.com/studio/projects/android-library): an AAR is a
  ZIP whose only mandatory entry is `AndroidManifest.xml`, with optional
  `classes.jar`, `res/`, `R.txt`, `public.txt`, `assets/`, `libs/*.jar`,
  `jni/<abi>/*.so`, `proguard.txt`, `lint.jar`, `api.jar` and `prefab/`.
- **GeckoView's own AARs.** Read 2026-12-16, Mozilla bug 1759727, "Add
  documentation for how to produce Android GeckoView universal (fat) AARs
  locally", open (https://bugzilla.mozilla.org/show_bug.cgi?id=1759727): the
  per-CPU artifacts are named like `geckoview-nightly-omni-<abi>-<version>.aar`;
  in the guide attached there, the arm64-v8a AAR was 60,624,426 bytes, and an
  unpacked AAR held `classes.jar` (about 1.5 MB), `assets/omni.ja` (about 3.8 MB)
  and, per CPU, `jni/<abi>/libxul.so` (about 126 MB uncompressed for arm64-v8a).
  Both figures are from comment 2 and from GeckoView 100, but from two
  different AARs (read 2026-12-21 through the fetch tool): the 60,624,426 bytes
  are the fetched `geckoview-nightly-omni-arm64-v8a` AAR, build
  100.0.20220309213717, in a fetch log timestamped 2022-03-10; the unpacked sizes
  (classes.jar 1,492,720 bytes, omni.ja 3,822,010, libxul.so 126,378,040) are an
  unzip listing of a `geckoview-default-omni` AAR, build 100.0.20220304152631,
  whose build id dates it to 2022-03-04. The current sizes are unknown. Read 2026-12-16, GeckoView's library build file
  (https://searchfox.org/firefox-main/source/mobile/android/geckoview/build.gradle):
  the assets folder "should contain only `omni.ja`" and native libraries come
  from the build's `dist/geckoview/lib`.
- **Size of an arm64-only APK that embeds it.** Unknown: no page read gives one.
  Secondary: Mozilla Hacks, 2018-09-13
  (https://hacks.mozilla.org/2018/09/focus-with-geckoview/), shows a GeckoView
  AAR "about 37 MB large" in 2018. Inferred from the bug 1759727 figures and
  section 2 below: an APK that stores `libxul.so` uncompressed for direct mapping
  carries roughly its uncompressed size, on the order of 100 MB or more, while
  one that stores it compressed is closer to the AAR's own size but the phone
  then unpacks it at install.

## 2. Linking it into an APK without Gradle

The phone build this would extend is the APK build script of
A-Viable-Fork/Trellising_App, build-apk.mjs in its scripts folder (read
2026-12-16 at commit e956d97). It runs javac with
`--release 8` against `android.jar`, d8 with `--min-api 29` (or, where d8 is
missing, `dalvik-exchange` or `dx` with `--min-sdk-version=26`; read
2026-12-21 at e956d97, lines 70 to 72 and 95 to 96), the older `aapt`
(not `aapt2`) to package the manifest, resources and assets, `aapt add` for
`classes.dex`, `zipalign -f 4`, and `apksigner sign` then `verify`. It has no
step for native libraries, a second dex input, library resources or a manifest
merge.

**Tools on the phone.** Read 2026-12-16, termux/termux-packages at commit
8ea4558: `packages/aapt` (version 16.0.0.4) has an `aapt2` subpackage,
`packages/d8` and `packages/apksigner` are version 37.0.0 and depend on
`openjdk-21`, and `packages/openjdk-21` is 21.0.13.1. The build script says
zipalign comes with Termux's aapt package. Whether that zipalign has the `-P`
option below is unknown.

**What each step would have to do**, inferred from the pages below; no build
was tried, so every step is unchecked:

1. **Get the artifacts.** The GeckoView AAR for one channel and CPU, plus its
   dependencies. Read 2026-12-16, GeckoView's `build.gradle` (above): it
   depends on `androidx.annotation`, `androidx.annotation.experimental`,
   `androidx.collection`, `androidx.core`, `androidx.lifecycle.common`,
   `androidx.lifecycle.process`, `play.services.fido` and
   `org.yaml:snakeyaml:2.2` (media3 only when a build option is on). Without
   Gradle each of these, and whatever they in turn need, is fetched and listed
   by hand. Which of them the published AAR's own dependency file requires is
   unknown, since that file was not reachable.
2. **Unpack the AAR.** `classes.jar`, `res/`, `R.txt`, `assets/omni.ja`,
   `jni/arm64-v8a/*.so` and its `AndroidManifest.xml`.
3. **Merge the manifests by hand.** Gradle's manifest merger is gone, so the
   library's entries are copied into the app's manifest. Read 2026-12-16,
   `mobile/android/geckoview/src/main/AndroidManifest.xml` and
   `AndroidManifest_overlay.jinja` on searchfox: the library asks for four
   permissions (network state, internet, wake lock, audio settings), declares a
   clipboard content provider, and generates roughly ten fixed services (crash
   helper, media, GPU, plugin, utility and others, some in isolated processes)
   plus two services per content slot, each in its own process, and sets a
   zygote preload class on `<application>`. The number of content slots is a
   build value the page does not give; the published AAR's manifest would show
   it.
4. **Resources.** Read 2026-12-16, Android developers, "AAPT2"
   (https://developer.android.com/tools/aapt2, last updated 2026-03-05): resources
   are compiled, then linked; `--extra-packages` "Generates the same `R.java`
   file, but with different package names", `--auto-add-overlay` and `-R` add
   library resources, and the page warns that a library which inlined its
   resource IDs as final breaks at run time when the app relinks them.
   Inferred: link the app's and GeckoView's compiled resources together with
   `--extra-packages org.mozilla.geckoview` so GeckoView's code finds its `R`
   class.
5. **Compile.** javac against `android.jar`, `classes.jar` and the dependency
   jars. Read (section 1): GeckoView uses Java 17 APIs; the current script
   compiles with `--release 8`, so that flag would change. Whether that matters
   for the app's own sources only, which call GeckoView but are compiled
   separately, is unknown.
6. **Dex.** d8 over the app's classes, `classes.jar`, the dependency jars and
   the generated `R` classes, with `--min-api 26` or higher (section 4). Whether
   d8 37.0.0 needs core library desugaring for GeckoView's Java 17 use is
   unknown.
7. **Package.** aapt2 link with the merged manifest, the linked resources and
   `assets/` holding `omni.ja` (plus the built-in extension, section 3), then
   add `classes.dex` (and `classes2.dex` if one dex overflows) and
   `lib/arm64-v8a/*.so`.
8. **Align, then sign.** Read 2026-12-16, Android developers, "zipalign"
   (https://developer.android.com/tools/zipalign, stored copy 2026-12-16):
   "If your APK contains shared libraries (`.so` files), use `-P 16` to ensure
   that they're aligned to a 16KiB page boundary", and with apksigner, zipalign
   "must be used **before** the APK file has been signed". Inferred: storing the
   `.so` files uncompressed and aligned lets the app keep them in the APK;
   storing them compressed needs the manifest to let the phone extract them.

## 3. A built-in extension and its messages to the app

Read 2026-12-16, GeckoView documentation, "Interacting with Web content",
source of the page at
https://raw.githubusercontent.com/mozilla-firefox/firefox/main/mobile/android/docs/geckoview/consumer/web-extensions.md
(stored copy 2026-10-11):

- **Install.** The extension folder ships inside the APK under `assets/`, with
  `manifest.json`, an `id` and a `version`, and is addressed as
  `resource://android/assets/<folder>/`. The app calls
  `runtime.getWebExtensionController().ensureBuiltIn("resource://android/assets/messaging/", "messaging@example.com")`
  (or `installBuiltIn`), giving the location and the extension's id.
- **Permissions.** `geckoViewAddons` is required for the messaging APIs;
  `nativeMessagingFromContent` lets content scripts use them too, and the page
  says it is "only available to privileged extensions such as built-in
  extensions" (the page's wording as the check, queue job ef22v, read it)
  and advises against it unless content scripts must talk to the app directly.
  The page's example manifest also lists `nativeMessaging`.
- **Extension side.** One-off messages:
  `browser.runtime.sendNativeMessage("browser", message)`. Two-way messages:
  `runtime.connectNative`. The name (`"browser"` in the example) is the app's
  choice and must match `[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)*`; no native host
  manifest file is needed.
- **App side.** From background scripts:
  `extension.setMessageDelegate(messageDelegate, "browser")`. From content
  scripts: `session.getWebExtensionController().setMessageDelegate(extension,
  delegate, "browser")`. `MessageDelegate.onMessage` receives the name, the
  message (a `JSONObject` for objects) and a sender whose `session` is set for
  content scripts and null for background scripts. Messages sent before the
  delegate is set are queued. `onConnect` hands the app a `Port`, with
  `setDelegate`, `onPortMessage`, `onDisconnect` and `postMessage` back to the
  extension.

Minimum code, inferred from those excerpts: one `manifest.json` with an id,
`geckoViewAddons` and a background script that calls `sendNativeMessage`; on the
app side, a `GeckoRuntime`, one `ensureBuiltIn` call, and a `MessageDelegate`
set on the returned extension. Read (constraints notes, section 2): the same
APIs are unsupported in regular Firefox for Android, where browser-compat-data
lists them as "Only available to privileged extensions in GeckoView 68 and later".

## 4. Minimum Android version and licence

- **Android floor.** Read 2026-12-16, Mozilla bug 1982312, "Raise minSdkVersion
  to 26 (Android 8) for Geckoview", fixed in the 145 branch, stored copy
  2026-11-17 (https://bugzilla.mozilla.org/show_bug.cgi?id=1982312), and the
  GeckoView wiki page (above): "GeckoView, Fenix, and Focus all require Android
  8.0 (Oreo, API 26) or later." Read 2026-12-16, Mozilla Future Releases blog,
  2025-09-15, stored copy 2026-12-16
  (https://blog.mozilla.org/futurereleases/2025/09/15/raising-the-minimum-android-version-for-firefox/):
  Firefox 144 raised Firefox for Android to Android 8.0 and ended 32-bit x86
  support. The Trellising build's `--min-api 29` is above that floor.
- **Licence.** Read 2026-12-16, GeckoView's `build.gradle` (above): the
  publishing block names "The Mozilla Public License, v. 2.0" as the
  artifact's licence. The native library bundles third-party code whose
  licences were not read.
- **MPL-2.0 beside an AGPL app.** Read 2026-12-16, Mozilla Public License 2.0
  (https://www.mozilla.org/en-US/MPL/2.0/, stored copy 2026-12-16): section 1.12
  names "the GNU Affero General Public License, Version 3.0, or any later
  versions" among the Secondary Licenses; section 3.3 lets you "create and
  distribute a Larger Work under terms of Your choice, provided that You also
  comply with the requirements of this License for the Covered Software", and
  lets the covered code go out under a Secondary License inside such a Larger
  Work unless it is marked "Incompatible With Secondary Licenses"; section 3.2
  requires the MPL code's source to be made available when it ships in
  executable form. Read 2026-12-16, MPL 2.0 FAQ, last updated 2024-01-30
  (https://www.mozilla.org/en-US/MPL/2.0/FAQ/): recipients must be told the
  source is available under the MPL, and notices may not be removed (FAQ
  questions 9, 10 and 14). Inferred: an AGPL app may bundle unmodified MPL
  GeckoView if it points recipients to GeckoView's source and keeps its
  notices; whether any GeckoView file carries the incompatibility notice, and
  the licence of `play-services-fido` (a Google library in its dependency
  list), are unknown.

## What these notes do not settle

Whether the app embeds GeckoView at all, which channel it tracks, whether the
APK carries one CPU or several, where the extra artifacts come from, and how
the app's licence statement names GeckoView are rulings for the owner of this
repository. These notes only say what the pages and files state.
