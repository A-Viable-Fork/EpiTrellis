---
Type: design
Purpose: "Propose the model side of EpiTrellis: a runtime that runs models over the function contract under leases, couples them to any periphery, and grabs what they encounter, with the instance supplying policy as functions."
Depends on: [spec/function.md, docs/departure-from-epistack.md, docs/findings/foreign-method-composition.md, docs/findings/verdict-is-per-encounter.md, docs/findings/probe-referent-stability.md]
Depended on by: [docs/corpus-index.md]
---

# Design: EpiTrellis's Runtime, v0.1

Generation, written 2026-12-14 by an agent for the owner, from the owner's brief v3 of that day, which replaces brief v2 and its two addenda. A design carries no authority over a finding and is expected to be overturned. Nothing here is built. Rulings are marked where they bind; everything else is proposal.

## Why it lives here

The owner ruled on 2026-12-14 that the runtime's mechanism lives in EpiTrellis and Research_OS supplies the policy, replacing an earlier ruling that put it in a Research_OS folder [ruling: the owner, 2026-12-14, addendum 2, section 1]. The reason is that EpiTrellis already is a substrate that absorbs other things without their cooperation: it runs on its own journal and function contract, it moved requirements to the receiver, and it wraps a foreign method byte for byte (`functions/concentration/`, `docs/departure-from-epistack.md`). What it lacks is the model side.

| Layer | Home | Holds |
|---|---|---|
| Mechanism | EpiTrellis | the loader, the function contract, the grab verb, typing degrees and binding files, the coupling and its adapters, drivers, leases, and a record function slot: the runtime emits events and owns no record [ruling: the owner, 2026-12-14, brief v3] |
| Type vocabulary | EpiStack, as the default and swappable | claim kinds, the gate kernel |
| Policy | the instance (Research_OS first) | the default record function (Research_OS `src/record.mjs`, whose journal's convergence is proved in Lean), roles, rulings, the root and its fixed evaluation set, the gate of record, scheduler parameters, node profiles, its system modules |
| Interface | Knowledge-Game | the review screen, the ruling queue |

The runtime imports nothing from an instance. Research_OS's scheduler, egress policy, record and gate reach it as functions under the contract, so someone with neither EpiStack nor Research_OS can run it with functions of their own. The working name is "EpiTrellis's runtime"; the name stays the owner's to choose.

## Scope of the first build

Brief v3 puts the coupling and typing degrees for outside MCP servers, the grab verb, the `vendor` driver and the `train` driver under "Later". The first build (milestone 3) is the loader extended with leases, the `batch` and `fake` drivers, the record function slot and the node profile, tested against the fake driver; the first job (milestone 4) runs on it. The sections on the coupling, typing and grab below are design for later, kept so the first build leaves room for them.

## Built on the function contract

Every moving part is a function in the sense of `spec/function.md`: an executable named `run`, ndjson on stdin and stdout, identified by `sha256(run)`, discovered by presence. That covers jobs (the prompt builder and the validators of one kind of work), drivers (how a model is reached), adapters (how a periphery is reached) and extractors (how a foreign result is read into a vocabulary). Three consequences follow at no extra cost.

The hash of a function is the configuration hash Research_OS's ruling 21 asks for: a record that names the `sha256(run)` of every function an attempt used, and the EpiTrellis commit that loaded them, names the whole configuration. The type signature the spec already proposes (event types in, event types out) lets the loader check a chain before it runs, which is the first use the spec's composition checking would get. Capabilities are applied by the sandbox from outside, and a function's own declaration counts for nothing, as the spec's capability section says.

Two constraints carry over from this repository's hard rules. The mechanism is Python standard library only, like the kernel, the probe and the scripts; an instance's functions may be written in anything, since they run as subprocesses. A function tolerates unknown event types; a driver that crashes on a record type it does not know is broken.

## The run

A job reads items, one ndjson line each: `{ v, event: "runtime.item", id, job, origin: { repo, commit, producer }, target, context: { repo, commit, paths }, budget: { attempts, max_tokens } }`. The id is the SHA-256 of the item's canonical JSON with `id` removed (keys sorted, no whitespace, UTF-8). Context is by reference, never pasted text. The runtime never writes the queue it reads.

The runtime asks the instance's scheduler function to open a lease, builds the prompt with the job's function (fixed prefix first, item last, so a model server's prompt cache carries the prefix), hands it to a driver, runs the job's validators, and emits events. It writes nothing itself: every event goes to the record function the instance supplies in the record slot, and Research_OS supplies `src/record.mjs`, so attempts land in its signed, append-only journal. A `runtime.start` event is emitted at spawn and a `runtime.record` event at the end, so an attempt that dies between them shows as a start with no record. A record function is a function like any other, ndjson in, identified by `sha256(run)`; someone without Research_OS supplies their own, and the `fake` tests supply one that appends to a file.

| Driver | Drives | Tools | When |
|---|---|---|---|
| `batch` | a local or API model, one item, output constrained to a schema | none | first |
| `fake` | fixtures | none | first, for tests |
| `vendor` | Claude Code or Codex CLI under a role file | the vendor's own | after the instance has the account and role files for it |
| `train` | a long lease that emits a checkpoint | n/a | reserved in the contract, not built |

The `runtime.record` event, one per attempt: `{ v, event: "runtime.record", run, lease, item, attempt, job, node, epitrellis, functions: [{ name, sha256 }], pins, prompt_sha256, output_sha256, model: { backend, name, quant, file_sha256, server_build }, sampling, tokens, ms, checks: [{ name, verdict, detail }], verdict, grade, lineage }`. `node` is a label from the instance's node profile, never a hostname. `pins` are the job's (for Math_Map's formal links: Math_Map and Mathlib). `verdict` is PASS, FAIL or ERROR, mechanical, from `checks` alone. `grade` is null unless a person grades it, and then carries who, the regime and the date. `lineage` holds the parent weights hash and the training-data manifest hash, null for a base model. A node profile, owned by the instance, lists devices, model servers with their concurrency, and enabled drivers; hardware is configuration, so the same code runs on one GPU or many.

The `batch` driver against llama-server, as its documentation reads on upstream `master` on 2026-12-14 (`tools/server/README.md`, SHA-256 `0de6f9409d1c02b0b8e855a03c581cf14d965d507c939671f5aa0705c4c63ac1`; secondary, and the forge's build is unread): on `/v1/chat/completions`, output is constrained by `response_format: { type: "json_schema", schema }`, and on `/completion` by `json_schema`; thinking is turned off per request by `chat_template_kwargs: { enable_thinking: false }` (honoured only by chat templates that read it) or `reasoning_effort: "none"`, and for the whole server by `--reasoning-budget 0`. These names move between builds, so the driver reads the forge's build (`llama-server --version` and `--help`) and its first test request checks both fields take effect before any item runs.

## The coupling

Every periphery keeps its own surface: an MCP server, an `api/`, a CLI. The runtime defines no transport. It fixes what every coupling carries, in the owner's image of a tractor's power take-off, one shaft any implement fits [expression: the owner, 2026-12-14], and one adapter per surface maps that onto the surface's own form.

| Every coupling carries | For Trellising (`knowledge-game/trellising/cli.mjs`) | For an MCP server |
|---|---|---|
| discovery, hashed | `commands` | `tools/list` |
| identity: actor class `model`, the lease, the role's hash | `--actor model --actor-id LEASE` | passed by the adapter; recorded when the server ignores it |
| effect class: read, propose, outbound, or never | the paper's permission table | the server's binding file; MCP's hints are enforced, never trusted |
| refusal with repair: why, and what would let it pass | exit 1 with the rule | an error result, or the adapter's refusal |
| provenance: command, input hash, output hash, verdict | its run log, and the record | the record |
| a per-lease budget and a kill | the lease | the lease |

Agents drive command surfaces, never screens. Composition never launders authority: each step runs under the permissions of the surface it touches, and a write lands only through its destination's gate. The optimizer, which commands a job sees and how they are presented to each model, is the stronger reason to build the coupling, and the hash of the presented set in each record makes it measurable.

## Typing a guest as it connects

An outside MCP server is a guest. It is typed as it connects, to the degree the owner approves, and each degree is one ruling that unlocks one capability, as everything here is: filling a type unlocks a capability, and leaving it empty costs that capability and nothing else [ruling: the owner, 2026-12-14, addendum 2, section 3, the table below].

| Degree | The owner approves | Unlocks |
|---|---|---|
| 0 | nothing | the floor: citable, grounds nothing |
| 1 | the signature, event types in and out | composition checks |
| 2 | each tool's effect class (read, propose, outbound; unbound means never) | writes within the class |
| 3 | an extractor, a receiver-side function identified by hash | grounding, with standing capped by what the supports deliver |
| 4 | a wholesale crossing | standing without per-claim review |

A per-server binding file records the degrees reached, in the manner of Math_Map's `mapfill/android.js`. The runtime may propose bindings and extractors and never approves them. Before an extractor is approved it is graded against fixtures on the table of `docs/findings/foreign-method-composition.md`: composes with signal, composes empty, composes only by invention, fails. An extractor can invent structure the source never held, and that table is where invention is caught. Research_OS's nanopub-epistack function, run with its rulings flag, is the precedent of a receiver-side crossing held to rulings.

The taint rule: a lease that has read a guest's output cannot make a write that guest's binding does not allow, after Math_Map's `compartment-context` label. Outward writes go through the outbound gate.

## The grabber at the front

The probe resolves an encounter to a stable referent locally, with no producer cooperation, and journals it (`probe/probe.py`). An agent's tool result that names something outside (a URL, a DOI, an MCP resource URI) is an encounter: it is grabbed first (referent resolved, two fetches compared, the encounter journaled), then typed by degree. Person and agent captures share one journal.

Two findings bind this. The address is kept when a fetch fails, since the probe's two losses of thirteen were discarded addresses (`docs/findings/probe-referent-stability.md`). Verdicts attach to encounters, never to objects or servers (`docs/findings/verdict-is-per-encounter.md`). A result that names nothing outside (a computed answer, a ranking, model text) is a function output keyed by its call hash, not an object, and the coupling sorts each result into one path or the other.

## Grab as a verb everywhere

Grab is one tool, callable anywhere by the person or an agent, and the caller says internal or external [expression: the owner, 2026-12-14]. Pointed at a link, internal is what is in front of you (the browser, the instance) and external is what the link points at. The probe already records both, the arrival and the resolved referent, and strips share tokens, so the toggle names what the grab is about while both are kept and linked.

Internal has two kinds: the environment (a tab, an app, a screen, which needs capture) and the record (a claim or a map entry, which already has an id). An internal grab carries its compartment label and stays in the vault. For an agent, internal means its own lease only: an agent account never sees the person's screen or browser, so the person grabs and the agent reads what was grabbed. A grab can be both, a document being edited, and then both are recorded and linked.

## The conflict with this repository's rules

`CLAUDE.md` says not to add a manifest format, a registry or a function vocabulary, and to say so and stop if a task seems to require one, because what a function should declare will be learned from the functions people write. Signatures, effect classes, binding files and typing degrees are that vocabulary. This document proposes them and adds none of them as a format: no schema, no loader change, no file a check reads. The owner's addendum asks for them to arrive as findings drawn from real functions, and that is the order proposed here. The first functions (`fake` and `batch`, one job, one adapter for Trellising) are written with no declarations; what each turns out to need is measured against fixtures and reported as a finding; only then does a vocabulary land, under a ruling that lifts the rule for that vocabulary alone.

## Open

The owner rules on: the name; whether the hard rule above is lifted, and for which vocabulary, once the findings exist; whether the lander's commit or a signing service is the signed act for a round; and a GPU grant per device where a node has more than one. Owed before code: the forge's llama-server build read and both request fields checked against it; the first functions as above, and Research_OS's pin of EpiTrellis moved to the commit that carries them.
