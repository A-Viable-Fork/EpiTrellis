---
Type: reference
Purpose: "Every document under docs/, trellises/ and spec/, plus README.md and CLAUDE.md, with its type and what it is for, so a reader can find the source of truth for any claim."
Depends on: [docs/document-style-guide.md, docs/findings/join-intersects-the-wrong-field.md, docs/findings/verdict-is-per-encounter.md, docs/findings/foreign-method-composition.md, docs/findings/foreign-method-input-shapes.md, spec/function.md, docs/design/pocket-revised-v0.2.md, docs/design/workflow-spec-v0.1.md, trellises/parent-decomposition-v1.5.md, trellises/child-receiver-substrate-v0.1.md, trellises/child-capture-dynamics-v0.1.md, trellises/phone-v1.md, docs/design/optional-vocabularies-v0.1.md, docs/design/firefox-constraints-notes-v0.1.md, docs/design/firefox-host-proposals-v0.1.md, docs/design/geckoview-build-notes-v0.1.md, docs/design/firefox-worker-check-android-v0.1.md]
Depended on by: [README.md]
---

# Corpus Index

This index covers what `verify-docs.py` scans: every `.md` file under `docs/`,
`trellises/` and `spec/`, plus `README.md` and `CLAUDE.md`. `probe/MANUAL.md` is
a document in this repository and is deliberately outside that scope, because it
is operating instructions for the instrument rather than a claim about the
system, and it carries no typed header.

| Path | Type | For |
|---|---|---|
| `README.md` | reference | Entry point. What this is as a design, and where the status and findings live |
| `CLAUDE.md` | specification | Standing rules for anyone or anything editing this repository |
| `spec/function.md` | specification | The calling convention. The waist |
| `docs/document-style-guide.md` | specification | Typed headers and the two checks |
| `docs/departure-from-epistack.md` | reference | What changed from the submission, maintained |
| `docs/status-ledger.md` | reference | Built, specified, deferred, open |
| `docs/compost-ledger.md` | reference | Killed approaches and their reactivation conditions |
| `docs/corpus-index.md` | reference | This document |
| `docs/findings/probe-referent-stability.md` | finding | What the probe established, with n and date |
| `docs/findings/verdict-is-per-encounter.md` | finding | A verdict describes an encounter; the bundle exports it as a property of the object |
| `docs/findings/join-intersects-the-wrong-field.md` | finding | The captured referent can be unique to the share, not the object, so join misses |
| `docs/findings/foreign-method-composition.md` | finding | Vendoring a foreign method: mechanism confirmed, composition untested |
| `docs/findings/foreign-method-input-shapes.md` | finding | What five competition methods consume, and whether the journal could supply it |
| `docs/design/pocket-revised-v0.2.md` | design | The phone application after measurement |
| `docs/design/workflow-spec-v0.1.md` | design | Licensing, layout, and the recalibration loop |
| `docs/design/optional-vocabularies-v0.1.md` | design | Why vocabularies became optional rather than forbidden, and what admits one |
| `docs/design/firefox-constraints-notes-v0.1.md` | reference | What Firefox and addons.mozilla.org allow a browser host, including installing, signing and API support on Firefox for Android, each answer marked read, inferred or unknown |
| `docs/design/firefox-host-proposals-v0.1.md` | design | The Firefox host: the overview checked against code, and four proposals for ruling |
| `docs/design/geckoview-build-notes-v0.1.md` | reference | GeckoView for the Android app: how it ships, a build without Gradle, built-in extension messaging, Android floor and licence, each answer marked |
| `docs/design/firefox-worker-check-android-v0.1.md` | reference | Steps to run the Worker runner's check page in Firefox for Android, which CI cannot reach |
| `trellises/parent-decomposition-v1.5.md` | reference | The function decomposition and its open sorries |
| `trellises/child-receiver-substrate-v0.1.md` | reference | Implementation program |
| `trellises/child-capture-dynamics-v0.1.md` | reference | Contestability program |
| `trellises/phone-v1.md` | reference | Operator self-governance, candidate sixth tier |
