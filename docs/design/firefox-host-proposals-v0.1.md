---
Type: design
Purpose: "The personal epistemic layer's first host, a Firefox extension under hosts/firefox/: what the code establishes about the overview it was planned from, and four proposals (folder layout, slots file, contract header, conformance suite) for the operator to rule on."
Depends on: [spec/function.md, docs/design/optional-vocabularies-v0.1.md]
Depended on by: [docs/corpus-index.md, docs/design/geckoview-build-notes-v0.1.md]
---

# Firefox Host: Verification and Proposals

v0.1 · 16 December 2026 · proposals only; nothing here binds until the operator rules

The operator ruled on 2026-12-16 that the personal epistemic layer lives in this
repository, hosts under `hosts/`, `hosts/firefox/` first. This document checks the
overview the plan was written from against the code, then proposes the four
shapes the operator asked to rule on before anything is built. Evidence marks:
**read** (opened at the commit named), **inferred**, **recalled**, **unknown**.

Commits read: EpiTrellis `3dde88a`, epistack `1a8f187`, Knowledge-Game `e233ed5`.

## Part 1: the overview against the code

| Overview says | Code says | Mark | Verdict |
|---|---|---|---|
| A function is an executable over newline-delimited JSON, identity SHA-256 of the file, discovery by presence | `spec/function.md` and `kernel/loader.py` say exactly this; the loader also searches `~/.epitrellis/functions` and needs the executable bit | read | confirmed |
| Functions `bundle`, `concentration`, `hosts`, `report` | The tree holds `bundle`, `concentration`, `join`, `recent`, `report`. `hosts` appears only as the README's worked example of adding a function; it is not in `functions/` | read | needs refinement |
| Device capture and a journal under stable addresses; probe runs on Android under Termux | `probe/probe.py`, `probe/MANUAL.md`; finding `probe-referent-stability.md`: 11 of 13 objects gave a verified referent | read | confirmed |
| `docs/status-ledger.md` is build truth | It is, and it lists function manifests and type signatures as specified, not built | read | confirmed |
| All checks pass | Every `scripts/verify-*.py` passes under Python 3.11 and 3.12 (CI runs 3.11, green on `main` 2026-12-15) and the kit gate passes; `verify-parity.py` fails under Python 3.13 on `referent_key('not a url')`, because `urllib.parse` changed. Termux ships a current Python, so the phone may fail where CI passes | read | needs refinement |
| epistack is the claim protocol and kernel, standing recomputable from support | The gate and analysis closure (17 files) is pure ES modules with a vendored pure-JS SHA-256; across all of `kernel/`, 16 of 50 files are classic scripts and 11 carry CommonJS exports (rechecked by a second session, 2026-12-16) | read | needs refinement |
| The epistack kernel can run in a browser | The gate gives identical receipts in a worker and on the main thread; the gate and analysis closure uses nothing Node-only (epistack draft PR #170). The api layer is not yet covered | read | plausible, for the gate |
| Worked cases: COVID origins (the Rootclaim debate), eggs, LHC | `corpora/covid`, `corpora/eggs` (nutrition, environment, economics, composite), `corpora/lhc`; `vendor/eggs/reading.json` is a build-time reading | read | confirmed |
| Grounding types: proof, measurement, result, conjecture, assertion | epistack's shared kinds are measurement, forum, declaration, comment, attribution, question; cases add their own (derivation, transformation, direct-study). Only measurement overlaps. Grades are a separate axis: ungraded, asserted, supported, corroborated, checked, independently rechecked, constitutive | read | needs refinement |
| Knowledge-Game skins are token sets under a contract (the skins phase, `api/skins.js`) | Confirmed; the token roles include seven grade roles and no kind roles. Colouring claims by type needs new token roles, a change to the skin contract in Knowledge-Game | read | needs refinement |
| Knowledge-Game claim lens | `periphery/root-lens.js`: reads only `api/community.js`, moves no grade by construction | read | confirmed |
| Invariants: no grade computed in the periphery; ranking moves no grade | Knowledge-Game binds them with `check-ranking-separation` and the import boundary check | read | confirmed |
| Knowledge-Game is the UI bundle, ruled 2026-12-09 | Its README opens "A set of interfaces over the EpiStack protocol: each way of reading, ranking, mapping or writing against a typed, graded claim graph is one surface among several, over one vendored kernel and one membrane", and it holds the feed, the starfield and the writing desk. No dated ruling text found on any of its 33 branches, epistack or Repo-Infrastructure (searched 2026-12-16) | read (role); unknown (date) | confirmed as the interface home; the 2026-12-09 date is unsourced |
| (not in the overview) | Knowledge-Game `api/extension-sandbox.js` runs code in a Worker with DOM absent and `fetch` limited to declared destinations; `manifests/network.json` plus `check-egress` declare and test egress. Corrected 2026-12-16 after a second session's recheck: candidate code is spliced into the scope that holds the saved real fetch and can call it directly, reaching any address, and under Node it can load `child_process`. The destination list is no boundary as built | read, reproduced | refuted as a reuse candidate until fixed |

### Rules in this repository the plan must meet

These are hard rules in `CLAUDE.md` and `spec/function.md`, and each bends a part
of the overview.

1. **No vocabulary may be required** (ruled 2026-12-14). A contract header and a
   slots file are vocabularies. A function with no header must still run, be
   discovered and be hashed, and a person must still be able to put it in a slot
   by hand.
2. **A vocabulary is earned, not designed ahead.** Of the ten slots, only report
   (`report`, `recent`), address (`bundle`) and arguably standing
   (`concentration`, which wraps a foreign warrant method) have a real function
   today. Extract, type, link, find support, notes source and producer have none.
3. **A declaration nobody enforces is worth nothing** (`spec/function.md`,
   capability declaration). "What it sends off the device" must be enforced by
   the host, or shown as declared and unenforced.
4. **Subprocess isolation, never in-process loading.** The JS/WASM runtime in a
   Worker is a separate context that talks only by message, so it keeps the
   licensing argument (no linking) and isolation, but this is a reading of the
   rule, not the rule's text. It needs a ruling.
5. **Python standard library only** in `kernel/`, `functions/`, `probe/`,
   `scripts/`. A browser host is JavaScript, and the licensing table has no row
   for `hosts/`.

### Risks found while verifying

- **Remote code** (recalled, unchecked): addons.mozilla.org policy forbids an
  extension from loading code from outside its package. "Add a function from a
  URL" that runs in the extension's own Worker may fail review, while the
  native-messaging path (code runs outside the extension) would not. A research
  job is queued to check the current policy text.
- **Firefox for Android and native messaging** (recalled, unchecked): believed
  unsupported, so the Android host may be Worker-only or Termux-based.
- **Same functions folder on every host** holds only for the native-messaging
  runtime. The Worker runtime cannot run the existing Python functions without
  bundling a Python, which the dependency rule resists. Conformance must say
  which runtimes each function claims.

## Part 2: proposals

Each proposal says what it is and what it would cost to change later.

### P1. Folder layout

```
hosts/
  LICENSE                AGPL-3.0, the licensing table's application layer
  conformance/           host-independent suite (P4); Python stdlib
    run.py               drives any host adapter over every function's cases
    adapters/            one small adapter per runtime
  firefox/
    manifest.json
    background/          runtime: worker runner, native-messaging client, journal store
    content/             highlight, shortcut, in-page marks
    pages/               contracts panel, sorting game, grounding profile, inbox
    helper/              native-messaging host: Python stdlib, calls kernel/loader.py
    vendor/              epistack kernel and Knowledge-Game views at pinned commits
    vendor/lock.json     commit and per-file hash, the epistack and Knowledge-Game pattern
    scripts/             JS tooling for this host only (build, vendor, test)
vocabularies/
  slots/slots-v0.json    P2
  types/                 type packs (data)
  names/                 vocabulary packs: renames, identity unchanged
fixtures/cases/          not yet: eggs, COVID, LHC as exported claim events
```

Changing it later costs moves, not rewrites. Two rules it asks for: JavaScript
and Node are allowed under `hosts/<name>/` only, and the vendoring script for a
host lives with that host, since `scripts/` stays Python. The alternative is one
`vocabularies/` per host; rejected because a slot added in one place must reach
every host without touching it.

### P2. Slots file

`vocabularies/slots/slots-v0.json`, CC0 like `spec/`, optional. One entry per slot:

```json
{
  "id": "standing",
  "label": "Standing",
  "consumes": ["claim", "link"],
  "emits": ["standing"],
  "fill": "one",
  "proposes": false,
  "status": "exercised",
  "exercised_by": ["concentration"]
}
```

`proposes: true` marks a slot whose output is a proposal (the AI slots): the host
labels each output with the filler's hash and model and moves no standing until
the person accepts. `status` is `exercised` (a real function fills it) or
`proposed` (named, unfilled), so the file obeys "earned, not designed ahead": a
proposed slot is shown as an empty socket and binds nothing. The person's own
choices (slot to hash) live on the device, never in this tree, and every change
of binding is a journal event, so the journal records which contract produced
each output. Adding a slot is one entry and touches no host.

### P3. Contract header

A comment block at the top of the `run` file itself, so the hash covers it and a
header cannot change without the function's identity changing:

```
# epitrellis:
#   slot: standing
#   consumes: claim, link
#   emits: standing
#   egress: none
#   model: none
#   runtimes: native
```

Any comment syntax (`#` or `//`); the host reads lines after `epitrellis:` until
the block ends. `egress` lists exact destinations or `none`; the Worker runtime
enforces it (the Knowledge-Game sandbox pattern, once its escape is fixed), the native runtime shows it as
declared and unenforced until the helper sandboxes processes. `runtimes` is
`native`, `worker` or both, which is what P4 tests. A function with no block runs
as before; it fills a slot only by the person's hand, and the Contracts panel
shows "no declaration". The alternative is a sidecar file beside `run`;
rejected because it can change while the hash stays the same, and the panel
would show a declaration the identity does not vouch for. `new-function`
writes the header, a `LICENSE` and one case for P4.

### P4. Conformance suite

Each function may carry cases: `functions/<name>/cases/<case>.in.ndjson`, an
optional `.args.json`, and `<case>.out.ndjson`, all synthetic and marked. The
suite (`hosts/conformance/run.py`, built 2026-12-16 with the Python loader as its first adapter) runs every case through every adapter the
function's `runtimes` names and compares outputs after canonical JSON
(sorted keys, no whitespace). An adapter is a command:
`adapter <function-dir> <input> [args]` printing the output, so a new host joins
by writing one adapter. First adapters: the Python loader (reference), a Node
Worker harness (stands in for the browser Worker; built 2026-12-16 as `hosts/conformance/adapters/worker`, running `hosts/firefox/background/worker-runner.js`), and the Firefox helper.

The suite also asserts, per host: identity (the host computes the same SHA-256
as `loader.py`); the empty stream; an unknown event type and a known event with
fields removed (the two existing tolerance cases); egress (a fixture function
that fetches an undeclared destination must fail on the Worker runtime); and
"proposals move nothing" (a `proposes` slot's output never changes a standing
until an accept event). Functions without cases still get the tolerance checks
they get today.

## Rulings

In Firefox the Worker runner lives in a sandboxed extension page, with no
extension API access; the rest of the extension keeps the strict default policy
[ruling: the operator, 2026-12-16].

The Android app that holds the layer lives in this repository under `app/`
(AGPL-3.0, the reserved row), reusing Trellising_App's phone build scripts
[ruling: the operator, 2026-12-16].

Slots file: P2 accepted as proposed. Contract header: inside the `run` file, as
in P3. Conformance suite: P4 accepted as proposed. A Worker that talks only by
newline-delimited JSON messages counts as subprocess isolation, so the Worker
runtime keeps both reasons for that rule [ruling: the operator, 2026-12-16, all four].

Folder layout: P1 accepted as proposed, including AGPL-3.0 for `hosts/` and
JavaScript and Node allowed under `hosts/<name>/` only [ruling: the operator, 2026-12-16].

Where it lives: inside this repository, hosts under `hosts/`, `hosts/firefox/`
first [ruling: the operator, 2026-12-16, in the startup brief for the Phone project].

Default ontology: epistack's shared kinds are the default, and more than one
default pack may ship [ruling: the operator, 2026-12-16].

## Android: the app holds the layer, three ways in

Revised by the operator 2026-12-16 [ruling: the operator, 2026-12-16, revised
addendum handed to the build]. On Android a phone app holds the layer: the
journal, the contracts and the functions folder. Browsers are windows onto it,
and all three ways in get built. The share sheet files an item from any app
under its stable address, capture only. An embedded browser (the app embeds
GeckoView and ships a built-in extension that messages the app natively) gives
the full experience, in-page marking included, with every function the app
holds. The standalone extension in regular Firefox for Android is the desktop
code; it cannot reach the app, so it runs functions in its own Worker, keeps its
own journal, and syncs with the app's journal by export and import first and a
shared sync later.

One extension codebase serves desktop Firefox, the GeckoView built-in and
regular Firefox for Android. The Worker runtime is common to all three; native
messaging on desktop and GeckoView messaging in the app are bridges to the full
functions folder. Firefox for Android has no native messaging, context menus,
sidebars or keyboard-shortcut commands (Mozilla's extension workshop page on
desktop and Android differences, secondary), so capture is a floating button a
content script shows on text selection and panels open as tabs, with shortcuts
and the sidebar as desktop extras. The conformance suite runs the same functions
on every way in, the app included, and requires the same outputs. Order: the
desktop extension stays the first milestone, then the GeckoView built-in, with
regular Firefox for Android following from the shared code.

What the code says against this, read at EpiTrellis main on 2026-12-16. No
Android app exists in this repository; `app/` is only a reserved row in the
licensing table. Share-sheet capture today is the probe running under Termux's
share receiver (`probe/MANUAL.md`), not an app, so "already works" holds for
the capture and not for an app. GeckoView ships as an Android library with
native code, normally pulled in through Gradle (recalled), while the operator's
phone builds (Trellising_App and Unattested) use no Gradle and no SDK download,
so embedding it on the phone is an open build question, and it adds tens of
megabytes to the app (recalled).

*Superseded 2026-12-16 by the section above, kept visible:* The extension also runs on Firefox for Android [ruling: the operator, 2026-12-16, addendum handed to the build]. Android has no native messaging, no context menus, no sidebars and no keyboard-shortcut commands (Mozilla's extension workshop page on desktop and Android differences, secondary; native messaging read in `docs/design/firefox-constraints-notes-v0.1.md`). So the message-only Worker is the primary runtime and the native helper in `hosts/firefox/helper/` is a desktop extra. Capture is a floating button a content script shows on text selection, with shortcuts as a desktop extra. The Contracts panel, the journal and the grounding profile are extension pages that open as tabs, with a sidebar only on desktop. A function that needs a local process on Android goes through the Termux probe as a later Android host. The conformance suite runs the Worker runtime on desktop and Android Firefox.  Two gaps follow. Running an unpacked or unsigned extension on Firefox for Android usually needs a desktop computer driving the phone over USB, or a signed package (recalled, unchecked), which matters for a phone-first workflow. And an app that embeds GeckoView can bundle its own extension and receive its native messages in the app (constraints note, inferred there), which is a later route to a local process on Android without Termux.

## Kind and support are two axes

Agreed by the operator 2026-12-16 as a direction; the shapes stay proposals.
A claim's kind (what sort of claim it is) comes from a type pack, epistack's
shared kinds by default. Its support (how well grounded it is) is the grade the
kernel computes. Math_Map's evidence levels (contradicted, unsupported,
unchecked, imprecise, tested, sourced, formal) are a support ladder, the same
axis as epistack's grades, so they enter through a translation pack into grades,
never as kinds. A journal then composes with Math_Map and the Atlas at the seam
the design already has. The grounding profile shows both: colour by kind, a
mark for support.

## What stays with the operator

The pilot community, what leaves the device by default,
the name, and rulings on P1 to P4 and on rule 4 (does a Worker count as
subprocess isolation).
