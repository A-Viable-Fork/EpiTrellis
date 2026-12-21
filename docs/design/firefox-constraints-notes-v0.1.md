---
Type: reference
Purpose: "What Firefox and addons.mozilla.org allow a browser host to do, read from their own pages on 2026-12-16, as reference for the Firefox host proposals; it recommends nothing."
Depends on: []
Depended on by: [docs/corpus-index.md]
---

# Firefox Constraints: Reference Notes

v0.1 · 16 December 2026, section 7 added the same day · reference only; no design recommendation

These notes answer six questions a Firefox host for this repository runs into,
and section 7 answers four more about Firefox for Android.
Each answer carries a mark: **read** (the page was opened on the date given,
with its URL, or the behaviour was tested on a device on the date given, with
who tested it), **secondary** (a page that reports on the platform rather than
the platform's own page or code, opened the same way), **inferred** (a reading
of read text, with the step named), or **unknown**. Where the fetch tool served a stored copy, the copy's own date is
given too. The questions came from the "Risks found" list in the Firefox host
verification draft (A-Viable-Fork/EpiTrellis draft pull request 6), where both
risks were recalled and unchecked.

## 1. addons.mozilla.org policy on remote or dynamic code

**The policy text.** Read 2026-12-16, Add-on Policies, last updated
2026-12-01 (https://extensionworkshop.com/documentation/publish/add-on-policies/,
source file in mozilla/extension-workshop on GitHub). Section 4, Development
Practices, says: "potentially dangerous APIs may only be used in ways that are
demonstrably safe, and code within add-ons that cannot be verified as behaving
safely and correctly may need to be refactored", and its item 2 says: "Add-ons
must be self-contained and not load remote code for execution." Section 5 says:
"Usage of the `userScripts` API is allowed for user script managers only. A user
script manager is an extension that allows users to manage website-specific
scripts." The user must install each script "using an explicit action" and be
able to see and remove installed scripts. Section 6 says: "If the add-on uses
native messaging, the Add-on Policies (including those related to user consent
and control) apply to any data sent to the native application as well." Section
6.3 says: "Leaking local or user-specific information to websites or other
applications (e.g. through native messaging) is prohibited."

**What the extension can technically run.** Read 2026-12-16, MDN, Content
Security Policy for extensions, last modified 2026-08-21
(https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Content_Security_Policy):
"Under the default CSP, extensions cannot evaluate strings as JavaScript", and
the CSP "covers ... web workers". It also says: "If your modified CSP allows
remote script injection, your extension will get rejected from addons.mozilla.org
(AMO) during the review." Code that needs eval-like constructs can be isolated
"in a sandboxed page"; MDN's compatibility data lists the `sandbox` manifest key
in Firefox from version 154 (read 2026-12-16, mdn/browser-compat-data,
webextensions/manifest/sandbox.json). Read 2026-12-16, Mozilla bug 1294996,
"Ignore CSP for blob URIs with moz-extension origin" (https://bugzilla.mozilla.org/show_bug.cgi?id=1294996):
resolved WONTFIX, a comment reports workers blocked by the CSP, and Mozilla wrote
it is "unlikely that we would broadly exempt moz-extension: blob urls from CSP
checks."

**Does it cover the three cases?**

- User-supplied JavaScript run in an extension Worker: the policy does not name
  this case; "remote code" is not defined in the text. Unknown how review treats
  it. Inferred from the CSP page and bug 1294996: under the default CSP the
  extension cannot turn a string or a blob: URL into a running Worker, so running
  such code needs either a changed CSP, which review rejects when it allows
  remote script, or a sandboxed page, whose review treatment is unknown.
- A file the user picks from disk: not named in the policy. It is not remote in
  the plain sense of the word, but it is code that is not in the package. Unknown
  how review treats it; the same technical limits apply as above (inferred).
- Code run outside the extension through native messaging: the policy names
  native messaging only for data: consent and control apply "to any data sent to
  the native application", and leaking local information through it is
  prohibited. It says nothing about what the native application executes.
  Inferred: the remote-code item binds code the add-on loads, and the native
  application is not loaded by the add-on, but no policy text says this.

## 2. Native messaging in Firefox for Android

Read 2026-12-16, mdn/browser-compat-data on GitHub,
webextensions/api/runtime.json: `runtime.connectNative` and
`runtime.sendNativeMessage` show `version_added: false` for Firefox for Android,
with the note "Only available to privileged extensions in GeckoView 68 and later."
Read 2026-12-16, GeckoView documentation, "Interacting with Web content"
(https://firefox-source-docs.mozilla.org/_sources/mobile/android/geckoview/consumer/web-extensions.rst.txt,
stored copy, date unknown): "When using GeckoView, native messaging can be used
for communicating to and from the browser", and "these APIs are only available
when the geckoViewAddons permission is present in the manifest.json file of the
extension." The messages go to the embedding Android app's `MessageDelegate`, not
to an executable on the device. Inferred from both: an extension installed in
Firefox for Android cannot reach a local helper by native messaging; only an app
that embeds GeckoView and bundles its own extension can.

## 3. Manifest V2 and V3 in Firefox today

- **Both versions stay.** Read 2026-12-16, Mozilla blog, 2025-02-25
  (https://blog.mozilla.org/en/firefox/firefox-manifest-v3-adblockers/, stored
  copy 2026-12-15): Manifest V2 support continues, "Firefox is keeping it
  alongside Manifest V3", with both blocking webRequest and declarativeNetRequest.
- **Background scripts.** Read 2026-12-16, mdn/browser-compat-data,
  webextensions/manifest/background.json: Firefox supports `background.scripts`
  and `background.page` (from 48), `background.type` (from 112) and
  `preferred_environment` (from 136); `background.service_worker` shows
  `version_added: false`. `persistent` is Manifest V2 only, with non-persistent
  pages from Firefox 106.
- **Workers from extension pages.** Read: the CSP page above says the extension
  CSP limits web workers to secure sources, which under the default
  `script-src 'self'` is the extension's own files. A Worker built from a file in
  the package is therefore allowed (inferred from 'self'); a direct statement
  that `new Worker()` works in a background script was not found. Unknown.
- **blob: workers.** Read: bug 1294996 above, blob: URLs from the extension's
  origin stay under the CSP, WONTFIX. The MDN CSP page does not mention blob:.
  Inferred: a blob: Worker fails under the default CSP. This bears on
  Knowledge-Game's api/extension-sandbox.js, which builds its Worker from an
  object URL.
- **WebAssembly.** Read, MDN CSP page: "WebAssembly cannot be used by default";
  extensions need `'wasm-unsafe-eval'` in `script-src`, accepted from Firefox 102.
  "Manifest V2 extensions in Firefox can use WebAssembly without
  'wasm-unsafe-eval' in their CSP for backward compatibility. However, this
  behavior isn't guaranteed" (Firefox bug 1770909).
- **Default CSPs.** Read, MDN CSP page: Manifest V2 `"script-src 'self';
  object-src 'self';"`, Manifest V3 `"script-src 'self'; upgrade-insecure-requests;"`.

## 4. Native messaging host manifest locations, and confined Firefox

Read 2026-12-16, MDN, Native manifests
(https://developer.mozilla.org/en-US/Add-ons/WebExtensions/Native_manifests,
last modified 2025-07-17, stored copy 2026-12-16):

- Linux: global `/usr/lib/mozilla/native-messaging-hosts/<name>.json` or
  `/usr/lib64/mozilla/native-messaging-hosts/<name>.json`; per user
  `~/.mozilla/native-messaging-hosts/<name>.json`.
- macOS: global `/Library/Application Support/Mozilla/NativeMessagingHosts/<name>.json`;
  per user `~/Library/Application Support/Mozilla/NativeMessagingHosts/<name>.json`.
- Windows: registry keys `HKEY_LOCAL_MACHINE\SOFTWARE\Mozilla\NativeMessagingHosts\<name>`
  or `HKEY_CURRENT_USER\SOFTWARE\Mozilla\NativeMessagingHosts\<name>`, whose
  default value "is the path to the manifest". Inferred: the file itself can then
  sit anywhere the value points.

**Flatpak and Snap.** Read 2026-12-16, Firefox source docs, "Native messaging
for a strictly-confined Firefox"
(https://source.firefox.dev/docs/toolkit/components/extensions/webextensions/native-messaging-portal-design.html,
stored copy 2026-12-15): a Firefox packaged as a snap or a flatpak is confined
and cannot find native manifests or launch hosts itself. It needs the
WebExtensions XDG desktop portal (pref `widget.use-xdg-desktop-portal.native-messaging`)
or the native messaging proxy (pref `widget.use-xdg-desktop-portal.native-messaging-proxy`).
"If the portal is not available, native messaging will not work (a generic error
is reported)." The portal has shipped in Ubuntu "as a distro patch starting with
release 22.04"; the proxy is "currently available in the Ubuntu 26.04". The
portal asks the user once per extension and native app pair; the proxy asks
nothing. Unknown: whether a Flatpak Firefox outside Ubuntu ships either.

## 5. Message size limits

Read 2026-12-16, MDN, Native messaging
(https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Native_messaging,
last modified 2026-08-27, stored copy 2026-12-15): "The maximum size of a single
message from the application is 1 MB. The maximum size of a message sent to the
application is 4 GB." Framing: "Each message is serialized using JSON, UTF-8
encoded and is preceded with an unsigned 32-bit value containing the message
length in native byte order." Unknown: whether "1 MB" means 1,000,000 or
1,048,576 bytes; the page does not say.

## 6. Access terms of the Retraction Watch data at Crossref

Read 2026-12-16:

- Crossref documentation, Retraction Watch
  (https://crossref.org/documentation/retrieve-metadata/retraction-watch/, last
  updated 2025-01-19, stored copy 2026-11-03): retractions appear in the REST
  API's `update-to` field; the full CSV is in a git repository
  (https://gitlab.com/crossref/retraction-watch-data), updated "once per working
  day". No registration or Metadata Plus requirement is mentioned. The page's own
  footer licenses the site's content CC BY 4.0, which is a licence on the page,
  not stated for the dataset.
- Crossref blog, 2023-09-12 (https://www.crossref.org/blog/news-crossref-and-retraction-watch/,
  stored copy 2026-11-11): the database "has been acquired by Crossref and made
  a public resource", to stay "always open".
- Retraction Watch, 2023-09-12: Crossref "will make it completely open and freely
  available".
- The GitLab repository's README (generated 2026-12-15) describes the columns and
  states no licence; the repository holds only README.md and retraction_watch.csv.

The formal licence of the dataset is unknown: none of the four pages names one.
The signed agreement Crossref links was not opened.

## 7. Firefox for Android: installing, signing, APIs and a selection button

**Corrected, 2026-12-21, by Claude Duet B (queue job ef20f),** after Duet A's
check of this section (queue job ef20v, draft pull request 31): bug 1880777's
details beyond its title and status are now marked unknown; the adb requirement
is marked inferred from `--adb-bin`; the two-factor post is quoted as it reads;
the selection-menu file's use of `mozcaretstatechanged` is restated; the Worker
placement is marked as an inference; and the forum reply is no longer
attributed to a person. The earlier wording is in this file's history.

**Corrected again, 2026-12-21, by Claude Duet B (queue job ef20g),** after Duet
A's check ef20fv: the five taps that unlock the debug menu leave bug 1880777's
unknown list, since the owner's phone test read them, and only "under Settings >
Advanced" stays unknown; the gloss after the two-factor quote is marked inferred.

These four questions came from queue job ef20 in the coordination ledger, which
asked for research behind the "Firefox for Android" section of the Firefox host
verification and proposals (A-Viable-Fork/EpiTrellis draft pull request 17).
That section records the install gap as recalled and unchecked. A note on the
marks: in mdn/browser-compat-data, an Android entry written as "mirror" copies
the desktop Firefox entry at build time, so it says nothing Android-specific;
answers that rest on one are marked inferred.

### 7.1 Installing a self-built extension with only an Android phone

- **Temporary loading needs a computer.** Read 2026-12-16, Extension Workshop,
  "Developing extensions for Firefox for Android", last update 2026-10-18
  (https://extensionworkshop.com/documentation/develop/developing-extensions-for-firefox-for-android,
  stored copy 2026-12-16): the steps run "On your development computer", with
  adb installed, the device attached "using a USB cable", USB debugging enabled
  and `web-ext run -t firefox-android`. It says "These instructions are for
  temporarily loading an extension." Read 2026-12-16, web-ext command reference
  (https://extensionworkshop.com/documentation/develop/web-ext-command-reference,
  published 2026-12-02): the `firefox-android` target needs `--android-device`,
  and the page gives adb only as `--adb-bin`, found on the path by default.
  Inferred from that option: the target needs the adb executable. Inferred: a phone alone cannot load an extension
  temporarily this way; whether adb running inside Termux against the same
  phone's wireless debugging could stand in for the computer is unknown.
- **Install from file, behind the debug menu.** Mozilla bug 1880777, "The
  option 'Install add-on from file' is missing on Android < 10"
  (https://bugzilla.mozilla.org/show_bug.cgi?id=1880777): its title and its
  resolved fixed status are secondary, read in bug 1876869's related-bugs list;
  the bug itself was not opened by the check (queue job ef20v), since no search
  led to it. Unknown until it is read: that the fix shipped in Firefox 133, that
  the option sits under Settings > Advanced once the debug menu is unlocked, and
  that Android below 10 takes ZIP files only. The unlock itself (tap the logo five
  times on the About Firefox page) is read, by the owner's phone test below. Read 2026-12-16, bug 1876869
  (https://bugzilla.mozilla.org/show_bug.cgi?id=1876869): reproduced on Nightly
  124. Which channels show the option is not stated in either bug. Read
  2026-12-16, a test on the owner's Android phone, reported in the project's
  Phone thread: after the five taps on the About Firefox page, release Firefox
  for Android shows the install-from-file option in Settings. That test did not
  install a file, so whether release takes an unsigned one is not shown by it.
  Secondary: ghacks, 2023-12-18, updated 2026-11-08
  (https://www.ghacks.net/2023/12/18/firefox-nightly-for-android-lets-you-install-add-ons-from-files)
  says it "works in the regular Firefox release, not only in Nightly", which
  the phone test now confirms, and that the file "must be signed by Mozilla".
- **Unsigned files.** Secondary: Mozilla Discourse thread "Is add-on loading
  from file possible in Firefox for Android 139.0.4?", a reply on 2025-06-25,
  stored copy 2026-10-26
  (https://discourse.mozilla.org/t/is-add-on-loading-from-file-possible-in-firefox-for-android-139-0-4/144353):
  "No, you can't install an unsigned add-on from a file in Firefox for Android",
  while Nightly can install an unsigned zipped add-on from a file. The page does
  not show the poster's role. Whether Beta accepts unsigned files is unknown.
- **Custom add-on collections.** Read 2026-12-16, Mozilla support article
  "Extended add-on support" (https://support.mozilla.org/en-US/kb/extended-add-support,
  no update date, marked no longer maintained): Beta or Nightly only, enabled
  from the debug menu with an addons.mozilla.org user ID and collection name,
  and "you will only be able to add add-ons that are listed on
  https://addons.mozilla.org/". Inferred: a collection cannot carry a
  self-distributed (unlisted) extension.

### 7.2 Getting a package signed for self-distribution

- **The route.** Read 2026-12-16, Extension Workshop, "Signing and distributing
  your add-on", last update 2024-08-21, stored copy 2026-12-16
  (https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/):
  self-distributed ("unlisted") extensions are still signed through
  addons.mozilla.org; "all add-ons undergo automated validation before they are
  signed"; signing can take up to 24 hours, longer if a manual review is
  triggered; self-distributed add-ons are "subject to be manually reviewed at
  any time after submission"; all submissions are subject to the Add-on
  Policies and the Distribution Agreement. Ways to sign: web upload,
  `web-ext sign` (version 8 and later handles first submissions and updates of
  self-distributed extensions), or the addons.mozilla.org APIs.
- **The command and its credentials.** Read 2026-12-16, web-ext command
  reference (above): `web-ext sign --channel unlisted` downloads a signed copy;
  `--api-key` and `--api-secret` are the addons.mozilla.org JWT issuer and
  secret, also read from `WEB_EXT_API_KEY` and `WEB_EXT_API_SECRET`;
  `--approval-timeout` defaults to 15 minutes; web-ext 10 "Now requires Node.js
  22 or later". Read 2026-12-16, addons-server API authentication documentation,
  stored copy 2026-12-16 (https://mozilla.github.io/addons-server/topics/api/auth.html):
  the key and secret come from the API Credentials Management Page on
  addons.mozilla.org; "Keep your API keys secret and never commit them to a
  public code repository"; whoever holds the secret "can make API requests on
  behalf of your user account". Read 2026-12-16, Mozilla Add-ons blog,
  2021-03-11 (https://blog.mozilla.org/addons/2021/03/11/two-factor-authentication-required-for-extension-developers):
  developers must turn on two-factor sign-in "for their Firefox Accounts"
  (inferred: the accounts they sign in to addons.mozilla.org with), while uploads through the external API are not asked for
  the second factor.
- **From Termux.** Read 2026-12-16, termux/termux-packages at commit 8ea4558
  (2026-12-16), `packages/nodejs/build.sh` and `packages/nodejs-lts/build.sh`:
  Termux packages Node.js 26.15.0 and 24.24.0, both above web-ext 10's floor.
  Whether web-ext and its dependencies install and run under Termux is unknown;
  nothing read tests it.
- **From CI.** Inferred from the two pages above: `web-ext sign` needs only
  Node.js, the network and the two values, which a CI job can take as secrets;
  no page read names a CI service.

### 7.3 Android support for the first milestone's APIs

Read 2026-12-16, mdn/browser-compat-data at commit d7167e4 (2026-12-16), the
`firefox_android` entries:

| Feature | Firefox for Android | Mark |
|---|---|---|
| `content_scripts` in the manifest | mirror of desktop (48) | inferred |
| background `scripts` | mirror of desktop (48) | inferred |
| background `service_worker` | mirror of desktop (not supported) | inferred |
| `storage.local` get and set | 48 | read |
| `tabs.create` | 54 | read |
| `runtime.getURL`, `runtime.sendMessage` | 48 | read |
| `runtime.connectNative` | not supported, "Only available to privileged extensions in GeckoView 68 and later" | read |
| `scripting.executeScript` | mirror of desktop (102) | inferred |
| `menus`, `commands`, `sidebarAction` | not supported | read |
| `Worker` constructor (web API) | mirror of desktop | inferred |
| `Selection`, `selectionchange` event | mirror of desktop | inferred |

Workers started from extension pages: browser-compat-data has no
extension-specific entry, so their support on Android is unknown and is what
the conformance run in Firefox would settle. Read 2026-12-16, Mozilla bug
1334891, "Support Web Workers created from content scripts", reopened, stored
copy 2026-12-09 (https://bugzilla.mozilla.org/show_bug.cgi?id=1334891): a Worker
created from a content script "seems to use the same origin as the page".
Inferred, not a recommendation (these notes make none): a Worker started from a
content script would carry the page's origin, which points the Worker runtime to
an extension page or the background. The bug names no Android-specific limit.

### 7.4 A floating button on text selection

- **The browser's own menu.** Read 2026-12-16, Firefox source,
  `mobile/shared/actors/SelectionActionDelegateChild.sys.mjs` on searchfox
  (https://searchfox.org/firefox-main/source/mobile/shared/actors/SelectionActionDelegateChild.sys.mjs):
  the selection menu on Android follows caret-state events; the file names
  `mozcaretstatechanged` only in a comment, and its code tests the `pagehide`
  and `deactivate` event types and acts on the reason each event carries. It hides on scrolling, on a press on
  the caret, when the selection becomes invisible, and on pagehide or
  deactivation. The file shows no way for page content to suppress the menu.
  Read 2026-12-16, GeckoView javadoc for `BasicSelectionActionDelegate`
  (https://mozilla.github.io/geckoview/javadoc/mozilla-central/org/mozilla/geckoview/BasicSelectionActionDelegate.html):
  the default delegate can use a floating toolbar; the page lists no default
  actions.
- **What a content script can do.** Inferred from 7.3: `selectionchange` and
  `Selection.getRangeAt` mirror desktop, so a content script can see the
  selection and place its own element near it. Unknown: whether tapping that
  element collapses the selection before the script reads it, whether the
  element and the browser's floating menu overlap, and whether either breaks
  the page's own selection handling. Nothing read answers these; a test on a
  phone would.
- **No menu entry.** Read (7.3): `menus` is not supported on Android, so an
  extension cannot add an item to the selection menu itself.

## What these notes do not settle

Whether a function a person adds from a file or a URL may run inside the
extension, whether the Android host uses a Worker, GeckoView or Termux, and what
leaves the device are rulings for the owner of this repository. These notes only
say what the platforms state.
