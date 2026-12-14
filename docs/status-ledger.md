---
Type: reference
Purpose: "What is built, what is specified and unbuilt, and what is deliberately deferred, so a reader can tell claims about the system from claims about the plan."
Depends on: [docs/document-style-guide.md, docs/findings/probe-referent-stability.md, docs/compost-ledger.md, docs/findings/foreign-method-composition.md]
Depended on by: [README.md, docs/departure-from-epistack.md]
---

# Status Ledger

## In one read

A measuring instrument runs on a phone with no app and no store. A loader runs
the functions in `functions/`, discovered by presence and identified by hash.
Every check in `scripts/` passes, and two of them caught real problems on their
first run. Everything else is specified, deferred, or open.

## How to read this ledger

**Built** means it runs and a check proves it.
**Specified** means it is written down and does not run.
**Deferred** means it is deliberately not being built yet, with a reason.
**Open** means nobody has an answer.

A claim not appearing here is not a claim about this system.

## Built

| Thing | Check |
|---|---|
| Referent normalization and object hashing | `functions/bundle`, two-party join demonstrated |
| One receiver encounters the same object more than once, and hashing collapses it | `probe.py bundle`, 19 references to 16 objects on one device |
| Capture via share sheet, no producer cooperation | `probe/probe.py`, 13 objects |
| Archive fallback with consent and capability-URL warning | `probe/probe.py` |
| Function loader: discovery, hashing, subprocess invocation | `scripts/verify-functions.py` |
| Every function in `functions/` runs against the fixture | `scripts/verify-functions.py` |
| Vendoring mechanism: foreign code sits in the tree keeping its bytes and its license, and is invoked | `scripts/verify-vendor.py`, `functions/concentration/` |
| Vendored bytes are unchanged since vendoring | `scripts/verify-vendor.py` |
| Privacy gate on real capture data | `scripts/verify-privacy.py` |
| License presence per function | `scripts/verify-license.py` |
| Unknown-event tolerance | `scripts/verify-functions.py` |
| Typed header on every document | `scripts/verify-docs.py` |
| Dependency reciprocity, Depends-on to Depended-on-by | `scripts/verify-docs.py` |
| Paths named in documents exist, and paths called absent do not | `scripts/verify-selfdescription.py` |

### The collapse, measured once

On the operator's device, 2026-08-14, 19 hashable references collapsed to 16
distinct objects. Two captures shared an address byte for byte, and a further
pair differed only in what `referent_key` normalizes away. Two objects were
encountered more than once, three repeat sightings in total.

This is the first evidence in this corpus that a receiver meets the same object
twice, which is the case referent hashing exists to handle, and it held without
anything having to agree. It is one device and one operator and it has no
finding document yet, deliberately: whether it belongs in the referent finding
or in its own is the operator's call and has not been made.

The same run excludes 9 of 28 findings from the bundle. Seven file shares have
no address, and two captures carried no URL and so have no reference row. The
bundle now reports both counts rather than dropping them silently.

## Established by measurement, as of August 2026

Moved here from the README on 2026-10-14 (read at commit 98f8f2b), so the README describes the design and this ledger holds what has been measured. The first two lines rest on `docs/findings/probe-referent-stability.md`; the others are marked.

- **Referents are stable.** Across thirteen objects encountered in ordinary reading over ten producers, eleven produced a verified, normalized address derived locally with no cooperation from the producer. Eight producers yielded referents: LessWrong, Substack, arXiv, X, Google Docs, YouTube, TikTok, Reddit. The other two, Facebook and NYT, were discarded by the instrument rather than by anything about the objects, because the probe throws away a referent when the fetch fails even though the shared URL was in hand. This was the thing most likely to break the whole idea, and it did not.
- **Payload is the real problem, and it splits three ways.** Not text at all (video). Withheld by the producer (Reddit serves a six-character stub, NYT refuses outright, the Internet Archive cannot rescue a paywall). Behind a client-side render.
- **Two parties who never coordinated join by hash.** Independently derived referents match across different URL forms. Set intersection, no agreement required. (The two-party join in Built above; `docs/findings/verdict-is-per-encounter.md`.)
- **What travels is small.** Roughly 210 bytes per object. At that size, publishing to five hosts costs nothing, which is why no gradient pulls anyone toward a single one. (Unsourced: the README stated this figure and no finding document in the tree holds it; it stands as a reading to re-derive, not a measurement.)

The competition field these measurements answer to (twenty-two public repositories carrying twenty-one submissions, fifteen with no license file) is recorded in `docs/departure-from-epistack.md`.

## Specified, not built

| Thing | Where |
|---|---|
| Function manifest and type signatures | `spec/function.md`, deliberately deferred |
| Vocabulary bundles and translators | design only; optional, never required (`docs/design/optional-vocabularies-v0.1.md`) |
| Capability precondition graph | parent trellis S-10 |
| Capture dependency closure over providers | child B, B-1. Algorithm exists in EpiStack |
| Learning-residue instrument | child B, B-2 |
| Client-independent state interchange | child A, A-3 |
| Release continuity after maintainer loss | child A, A-5 |

## Deferred, with reason

**Function distribution and registries.** Local loading only. What a function
must declare about itself will be learned from the functions people write.

**`verify-docs.py` number checking.** Header and dependency checking is
achievable now. Checking that cited figures match the journal needs a findings
pipeline that does not exist. Documents can still drift, and one currently has:
`docs/design/pocket-revised-v0.2.md` cites nine objects across seven producers
where the finding holds thirteen across ten, and lists TikTok and Google Docs as
absent from a corpus that measured both. It now carries a dated correction, and
no script caught either error.

**The self-governance tier.** An operator's policy over their own device.
Probably a sixth tier in the decomposition, unrecorded.

## Open

Game-integrity residue is unpublishable in principle, so opening the learning
loop works for boundary functions and fails where concentration occurred.

Fork-choice coordination survives every resource being portable.

Whether n=1 value is enough to hold anyone. This is the most likely cause of
death and no architecture substitutes for it.

Whether the object population that resists capture is large. The probe measured
objects that were shareable, which selects on the property being tested.
