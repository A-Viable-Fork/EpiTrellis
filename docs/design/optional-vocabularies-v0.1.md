---
Type: design
Purpose: "Why the standing rule against vocabularies was narrowed on 2026-12-14 from forbidding any vocabulary to forbidding a required one, what an optional vocabulary must satisfy to be admitted, and the capture risk that remains."
Depends on: [spec/function.md, docs/departure-from-epistack.md, trellises/parent-decomposition-v1.5.md, docs/document-style-guide.md]
Depended on by: [CLAUDE.md, docs/corpus-index.md, docs/design/firefox-host-proposals-v0.1.md]
---

# Optional Vocabularies

v0.1 · 14 December 2026 · ruled by the operator on 2026-12-14

## The change

Until 2026-12-14, `CLAUDE.md` said: do not add a manifest format, a registry, or
a function vocabulary, and if a task seems to require one, say so and stop. That
rule is narrowed. The waist still carries no vocabulary, and no vocabulary may
be required for a function to run, be discovered, or join. Vocabularies may now
be offered as optional, swappable typed layers, admitted once real functions
exercise them. The old text stays visible in `CLAUDE.md` with its date, as the
repository's own rule asks.

## Why

The rule and the specification had drifted apart. `spec/function.md` already
treats a manifest as "a separate, forkable vocabulary" that a function may omit
and still run, and type signatures as a declaration that unlocks composition
checking while "a function that declares nothing still runs." That is the
optional-vocabulary model. The standing rule forbade adding any vocabulary at
all, so the specification described a layer the rules made impossible to fill.

The rule's purpose was to stop a vocabulary being designed ahead and then made a
condition of membership. That is exactly how the eleven invariants failed:
twenty-one independent implementations varied on nearly every dimension the
eleven fixed, and the record in `docs/departure-from-epistack.md` turned the
invariants from conditions of membership into preconditions of capabilities.
The parent trellis kills "any decomposition that fixes a vocabulary where the
population varies." Each of those targets a vocabulary that is required. None of
them targets one a receiver may decline.

Three pieces of work were each heading for a separate exception to the old rule:
the runtime's binding files and typing degrees, the claim layer drawn from
epistack, and the event format of a multi-model review harness. One narrowed
rule covers all three without exceptions.

## What an optional vocabulary must satisfy

**The waist works with none loaded.** Running, hashing, discovery and the
journal behave identically when no vocabulary is present. A change that makes
any of them depend on a vocabulary is a breach of this rule, not an extension of
it.

**Declining it costs capabilities and nothing else.** A function or a receiver
that ignores a vocabulary falls to the untyped floor and still runs. The existing
rule that functions tolerate unknown event types already guarantees most of
this, and `verify-functions.py` already tests it.

**It is earned, not designed ahead.** A vocabulary is admitted once real
functions exercise it. Functions that predate this repository count: a
vocabulary drawn from the twenty-one competition implementations is earned by
them, provided it leaves open the dimensions on which they varied. Material from
the operator's own prior programs is held to the stricter entry the parent
trellis already sets for it (L11, borrowed structure must be decomposed slot by
slot before it enters).

**It is swappable.** Two vocabularies for the same job can coexist, and a
translator between them is a function like any other.

## The risk that remains

Optional can become mandatory through adoption. If one default vocabulary
unlocks everything useful, nobody can afford to decline it, and the forced
vocabulary returns by network effect rather than by rule. This is the parent
trellis's capture-closure question (S-20: apparent exit diversity that collapses
under a rests-on closure is fake exit diversity) applied to vocabularies instead
of providers.

The check is to report, per job, how many vocabularies are in use and how
concentrated adoption is, and to treat a job served by one vocabulary as a known
risk rather than a settled standard. Nothing measures this yet. Until something
does, a vocabulary's admission note should say which jobs it would be the only
vocabulary for.

## What has not changed

There is still no registry and no distribution. Local loading only. The
licensing answer, subprocess isolation, and the privacy gate are untouched.
