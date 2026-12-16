#!/usr/bin/env python3
"""Start a new function: a `run` with its contract header, a LICENSE, and one case.

    python3 scripts/new-function.py <name> --slot <id> [--consumes a,b]
        [--emits c] [--egress none] [--model none] [--runtimes native]
        [--license Apache-2.0] [--into DIR]

The header is the comment block inside `run` that the owner ruled on
2026-12-16 (docs/design/firefox-host-proposals-v0.1.md), so the function's hash
covers it. Fields left unset are written as `none`, except slot, which is given.
This script does not read the slots vocabulary: a slot id is whatever the
author types, and the vocabulary stays optional for every part of the tree.

The `run` it writes is Python standard library only. It reads newline-delimited
JSON on stdin, skips lines that do not parse and events it does not consume,
and prints nothing until someone writes its body, so it already passes the
function check's tolerance cases.

LICENSE: asks which licence when run at a terminal, defaulting to Apache-2.0;
with --license, or with no terminal, it does not ask. Apache-2.0 and MIT get a
short file pointing at the full text; any other answer is written as given, for
the author to complete.

One case goes under cases/: empty.in.ndjson and empty.out.ndjson, both empty,
the shape the conformance suite reads (an empty stream in, nothing out).

--into puts the function under another functions folder (the default is this
repository's functions/), which is how scripts/verify-header.py tests it
without touching the tree. An existing folder is never overwritten."""
import argparse, datetime, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

RUN = '''#!/usr/bin/env python3
# epitrellis:
#   slot: {slot}
#   consumes: {consumes}
#   emits: {emits}
#   egress: {egress}
#   model: {model}
#   runtimes: {runtimes}
"""{name}: describe what this function does in one line."""
import json, sys

CONSUMES = {consumes_list!r}

rows = []
for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    try:
        r = json.loads(line)
    except ValueError:
        continue
    if isinstance(r, dict) and (not CONSUMES or r.get("event") in CONSUMES):
        rows.append(r)

# Write the function here. Read fields with r.get(...), never r[...]: the journal
# grows and an event may lack any field. Print newline-delimited JSON for
# machines, or plain lines for a person.
'''

LICENSES = {
    "Apache-2.0": "Apache License 2.0\n\nCopyright {year} {holder}\n\nSee ../../LICENSE-APACHE.txt for the full text.\n",
    "MIT": "MIT License\n\nCopyright (c) {year} {holder}\n\nAdd the MIT licence text here before release.\n",
}


def listed(value):
    items = [x.strip() for x in (value or "").split(",") if x.strip()]
    return items if items and items != ["none"] else []


def main(argv):
    ap = argparse.ArgumentParser(description="Start a new EpiTrellis function.")
    ap.add_argument("name")
    ap.add_argument("--slot", required=True)
    ap.add_argument("--consumes", default="none")
    ap.add_argument("--emits", default="none")
    ap.add_argument("--egress", default="none")
    ap.add_argument("--model", default="none")
    ap.add_argument("--runtimes", default="native")
    ap.add_argument("--license")
    ap.add_argument("--holder", default="Epitrellis contributors")
    ap.add_argument("--into", default=os.path.join(ROOT, "functions"))
    a = ap.parse_args(argv)

    if not re.fullmatch(r"[a-z][a-z0-9_-]*", a.name):
        print("name must be lower case letters, digits, - or _", file=sys.stderr); return 2
    if not re.fullmatch(r"[a-z][a-z0-9_]*", a.slot):
        print("slot must be lower case letters, digits or _", file=sys.stderr); return 2
    d = os.path.join(a.into, a.name)
    if os.path.exists(d):
        print("%s already exists; nothing written" % d, file=sys.stderr); return 1

    lic = a.license
    if lic is None:
        if sys.stdin.isatty():
            lic = input("Licence for %s [Apache-2.0]: " % a.name).strip() or "Apache-2.0"
        else:
            lic = "Apache-2.0"

    fields = {k: ", ".join(listed(getattr(a, k))) or "none" for k in ("consumes", "emits", "egress", "runtimes")}
    os.makedirs(os.path.join(d, "cases"))
    run = os.path.join(d, "run")
    with open(run, "w", encoding="utf-8") as f:
        f.write(RUN.format(name=a.name, slot=a.slot, model=a.model.strip() or "none",
                           consumes_list=listed(a.consumes), **fields))
    os.chmod(run, 0o755)
    year = datetime.date.today().year
    body = LICENSES.get(lic, "%s\n\nCopyright {year} {holder}\n\nAdd the full licence text or a pointer to it.\n" % lic)
    with open(os.path.join(d, "LICENSE"), "w", encoding="utf-8") as f:
        f.write(body.format(year=year, holder=a.holder))
    for case in ("empty.in.ndjson", "empty.out.ndjson"):
        open(os.path.join(d, "cases", case), "w").close()
    print("wrote %s (run, LICENSE %s, cases/empty.in.ndjson and empty.out.ndjson)" % (d, lic))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
