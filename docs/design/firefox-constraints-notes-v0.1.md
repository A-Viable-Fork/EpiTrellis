---
Type: reference
Purpose: "What Firefox and addons.mozilla.org allow a browser host to do, read from their own pages on 2026-12-16, as reference for the Firefox host proposals; it recommends nothing."
Depends on: []
Depended on by: [docs/corpus-index.md, docs/design/geckoview-build-notes-v0.1.md]
---

# Firefox Constraints: Reference Notes

v0.1 · 16 December 2026 · reference only; no design recommendation

These notes answer six questions a Firefox host for this repository runs into.
Each answer carries a mark: **read** (the page was opened on the date given,
with its URL), **inferred** (a reading of read text, with the step named), or
**unknown**. Where the fetch tool served a stored copy, the copy's own date is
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

## What these notes do not settle

Whether a function a person adds from a file or a URL may run inside the
extension, whether the Android host uses a Worker, GeckoView or Termux, and what
leaves the device are rulings for the owner of this repository. These notes only
say what the platforms state.
