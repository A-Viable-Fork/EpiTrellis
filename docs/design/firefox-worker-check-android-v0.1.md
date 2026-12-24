---
Type: reference
Purpose: "Steps for the owner to run the Worker runner's check page in Firefox for Android, the run CI cannot make because CI has no Android device (queue job ef21)."
Depends on: []
Depended on by: [docs/corpus-index.md]
---

# Worker check on Firefox for Android

v0.1 · 21 December 2026 · steps for the owner

CI runs the Worker runner's cases in desktop Firefox (`hosts/firefox/scripts/test-worker-firefox.mjs`, the `firefox-worker` job in `.github/workflows/verify.yml`). The same page runs in Firefox for Android by hand. It needs a computer with Node and a clone of this repository, and the phone on the same network. Nothing is installed on the phone, and the page reads and stores nothing on it.

1. On the computer, from the repository root: `node hosts/firefox/scripts/serve-worker-check.mjs --host 0.0.0.0`. It prints a port (8765 by default).
2. Find the computer's address on the local network (for example `ip -4 addr` on Linux).
3. In Firefox for Android, open `http://ADDRESS:8765/worker-check.html` with that address.
4. The page shows "N of N checks as expected" with one line per check, under the browser's user agent string. A line that starts with FAIL names what failed.
5. Stop the server with Ctrl-C.

What the page checks: a function's output comes back; a fetch reaches only an exact declared destination, counted by the server; a redirect from a declared destination does not reach the other address; no network, storage or worker entry point is open inside the Worker; and code generation from strings is closed.

What it cannot check: the runner inside the extension's own pages, which needs the extension installed (EpiTrellis draft PR 30 has a manual runner check page for that, for Firefox 154 or later). The page runs over plain HTTP on the local network, so run it only on a network you trust, and stop the server afterwards.
