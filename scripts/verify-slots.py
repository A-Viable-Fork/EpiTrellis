#!/usr/bin/env python3
"""The slots file is well formed, honest about which slots are filled, and optional.

vocabularies/slots/slots-v0.json names the places a host can put a function
(address, report, standing and the rest). It is a vocabulary, and no vocabulary
may be required (CLAUDE.md), so this check holds three things.

The file parses as a list of entries with exactly the shape the design doc gives
(id, label, consumes, emits, fill, proposes, status, exercised_by), and every id
is unique, because a host binds a person's choice to a slot by its id and two
slots with one id would silently share a binding.

A slot marked exercised names at least one real folder under functions/, and a
slot marked proposed names none. "A vocabulary is earned, not designed ahead":
the file may name a slot nobody fills yet, but it may not claim a filler that is
not in the tree.

No waist code reads it. Nothing under kernel/, functions/, probe/ or scripts/
(other than this check) may mention the file, so a receiver that never ships it
loses nothing but the sockets a host draws.

`--file PATH` checks another copy instead, which is how the planted-duplicate
case is run by hand; `--selftest` plants a duplicate id in memory and confirms
the check refuses it."""
import json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REL = "vocabularies/slots/slots-v0.json"
KEYS = ["id", "label", "consumes", "emits", "fill", "proposes", "status", "exercised_by"]
WAIST = ["kernel", "functions", "probe", "scripts"]
NEEDLES = ("slots-v0", "vocabularies/slots")


def problems(entries, functions):
    out = []
    if not isinstance(entries, list) or not entries:
        return ["the file is not a non-empty list of slot entries"]
    seen = set()
    for i, e in enumerate(entries):
        where = "entry %d" % i
        if not isinstance(e, dict):
            out.append("%s: not an object" % where); continue
        if list(e.keys()) != KEYS:
            out.append("%s: keys %s, expected %s" % (where, list(e.keys()), KEYS)); continue
        where = "slot %r" % e["id"]
        if not isinstance(e["id"], str) or not e["id"]:
            out.append("%s: id must be a non-empty string" % where)
        elif e["id"] in seen:
            out.append("%s: duplicate id" % where)
        seen.add(e["id"])
        if not isinstance(e["label"], str) or not e["label"]:
            out.append("%s: label must be a non-empty string" % where)
        for k in ("consumes", "emits", "exercised_by"):
            if not isinstance(e[k], list) or not all(isinstance(x, str) and x for x in e[k]):
                out.append("%s: %s must be a list of non-empty strings" % (where, k))
        if e["fill"] not in ("one", "many"):
            out.append("%s: fill must be one or many" % where)
        if not isinstance(e["proposes"], bool):
            out.append("%s: proposes must be true or false" % where)
        if e["status"] == "exercised":
            if not e["exercised_by"]:
                out.append("%s: exercised but names no function" % where)
            for f in e["exercised_by"] if isinstance(e["exercised_by"], list) else []:
                if f not in functions:
                    out.append("%s: exercised_by names %r, which is not a folder under functions/" % (where, f))
        elif e["status"] == "proposed":
            if e["exercised_by"]:
                out.append("%s: proposed but names a filler; a proposed slot binds nothing" % where)
        else:
            out.append("%s: status must be exercised or proposed" % where)
    return out


def waist_readers():
    hits, me = [], os.path.abspath(__file__)
    for top in WAIST:
        for dirpath, dirnames, files in os.walk(os.path.join(ROOT, top)):
            dirnames[:] = [d for d in dirnames if d not in ("__pycache__", ".git")]
            for name in files:
                p = os.path.join(dirpath, name)
                if os.path.abspath(p) == me:
                    continue
                try:
                    text = open(p, encoding="utf-8", errors="replace").read()
                except OSError:
                    continue
                if any(n in text for n in NEEDLES):
                    hits.append(os.path.relpath(p, ROOT))
    return hits


def main(argv):
    fn_dir = os.path.join(ROOT, "functions")
    functions = {d for d in os.listdir(fn_dir) if os.path.isdir(os.path.join(fn_dir, d))}
    if "--selftest" in argv:
        good = json.load(open(os.path.join(ROOT, REL), encoding="utf-8"))
        planted = good + [dict(good[0])]
        ghost = [dict(good[0], exercised_by=["no-such-function"])] + good[1:]
        ok = (not problems(good, functions)
              and any("duplicate id" in p for p in problems(planted, functions))
              and any("not a folder under functions/" in p for p in problems(ghost, functions)))
        print("slots selftest %s (clean file passes, planted duplicate id and unknown filler refused)"
              % ("passed" if ok else "FAILED"))
        return 0 if ok else 1
    path = argv[argv.index("--file") + 1] if "--file" in argv else os.path.join(ROOT, REL)
    try:
        entries = json.load(open(path, encoding="utf-8"))
    except (OSError, ValueError) as e:
        print("SLOTS CHECK FAILED\n\n  %s does not parse: %s" % (path, e)); return 1
    found = problems(entries, functions)
    found += ["%s reads the slots file; it must stay optional" % h for h in waist_readers()]
    if found:
        print("SLOTS CHECK FAILED\n")
        for p in found: print("  " + p)
        return 1
    ex = [e["id"] for e in entries if e["status"] == "exercised"]
    print("slots check passed: %d slots, %d exercised (%s), no waist code reads the file"
          % (len(entries), len(ex), ", ".join(ex)))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
