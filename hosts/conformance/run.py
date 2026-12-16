#!/usr/bin/env python3
"""The conformance suite: every host runs every function the same way.

Accepted by the owner on 2026-12-16 (docs/design/firefox-host-proposals-v0.1.md).
Python standard library only.

Cases. A function may carry cases in functions/<name>/cases/: <case>.in.ndjson,
an optional <case>.args.json (a JSON list of arguments; an argument written
"case:<file>" names a file in the same cases folder and is passed as its full
path), and <case>.out.ndjson. Every case runs through every adapter that the
function's contract header names under runtimes (native when it has no header
or no runtimes), and the output must equal the .out file after both are
canonicalized: each line that parses as JSON becomes its JSON with sorted keys
and no whitespace, and each line that does not becomes that text as a JSON
string, so a function that prints for a person is compared too.

Per adapter. For every function it runs, an adapter must also: compute the same
identity as kernel/loader.py (SHA-256 of run); accept an empty stream; accept
an unknown event type; accept known events with fields removed or added. These
are the two tolerance cases scripts/verify-functions.py runs, now asked of
every host. They use the function's first case's arguments when it has cases.

An adapter is an executable in adapters/ named for its runtime:
`adapter <function-dir> <input> [args]` prints the output, and
`adapter --hash <function-dir>` prints the identity. The first is native, which
calls the loader itself.

    python3 hosts/conformance/run.py              the repository's functions
    python3 hosts/conformance/run.py --functions DIR
    python3 hosts/conformance/run.py --selftest   a wrong .out must fail, naming its case
"""
import json, os, shutil, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, "kernel"))
import loader

ADAPTERS = os.path.join(HERE, "adapters")
FIXTURE = os.path.join(ROOT, "fixtures", "synthetic", "journal.ndjson")
UNKNOWN = [{"synthetic": True, "event": "unknown_future_type", "x": 1}]
STRIPPED = [
    {"synthetic": True, "event": "finding"},
    {"synthetic": True, "event": "finding", "kind": "stable_referent", "unknown_field": {"nested": [1, 2]}, "flags": []},
    {"synthetic": True, "event": "reference"},
    {"synthetic": True, "event": "capture", "later_addition": None},
    {"synthetic": True, "event": "fetch_pair"},
    {"synthetic": True, "event": "archive_attempt"},
]


def canonical(text):
    out = []
    for raw in text.splitlines():
        if not raw.strip():
            continue
        try:
            v = json.loads(raw)
        except ValueError:
            v = raw
        out.append(json.dumps(v, sort_keys=True, separators=(",", ":"), ensure_ascii=False))
    return out


def cases_of(fdir):
    cdir = os.path.join(fdir, "cases")
    if not os.path.isdir(cdir):
        return []
    names = sorted(f[:-len(".in.ndjson")] for f in os.listdir(cdir) if f.endswith(".in.ndjson"))
    out = []
    for n in names:
        args = []
        ap = os.path.join(cdir, n + ".args.json")
        if os.path.exists(ap):
            args = json.load(open(ap, encoding="utf-8"))
            args = [os.path.join(cdir, a[5:]) if isinstance(a, str) and a.startswith("case:") else str(a) for a in args]
        out.append({"name": n, "in": os.path.join(cdir, n + ".in.ndjson"),
                    "out": os.path.join(cdir, n + ".out.ndjson"), "args": args})
    return out


def adapter_run(adapter, fdir, inp, args):
    p = subprocess.run([adapter, fdir, inp] + list(args), capture_output=True, text=True, timeout=180)
    return p.returncode, p.stdout, p.stderr


def write_events(path, events):
    with open(path, "w", encoding="utf-8") as f:
        for e in events:
            f.write(json.dumps(e) + "\n")


def suite(functions_dir):
    fails, passes = [], 0
    tmp = tempfile.mkdtemp(prefix="epitrellis-conformance-")
    try:
        fixture = loader.read_journal(FIXTURE)
        inputs = {"empty stream": [], "unknown event type": fixture + UNKNOWN,
                  "known events with fields removed or added": fixture + STRIPPED}
        paths = {}
        for i, (label, ev) in enumerate(inputs.items()):
            paths[label] = os.path.join(tmp, "t%d.ndjson" % i)
            write_events(paths[label], ev)
        for name in sorted(os.listdir(functions_dir)):
            fdir = os.path.join(functions_dir, name)
            run = os.path.join(fdir, "run")
            if not (os.path.isfile(run) and os.access(run, os.X_OK)):
                continue
            header, problems = loader.read_header(run)
            runtimes = header.get("runtimes") or ["native"]
            cases = cases_of(fdir)
            for rt in runtimes:
                adapter = os.path.join(ADAPTERS, rt)
                tag = "%s on %s" % (name, rt)
                if not os.access(adapter, os.X_OK):
                    fails.append("%s: no adapter for runtime %r" % (tag, rt)); continue
                h = subprocess.run([adapter, "--hash", fdir], capture_output=True, text=True).stdout.strip()
                if h != loader.sha256_file(run):
                    fails.append("%s: identity %s differs from the loader's %s" % (tag, h[:12], loader.sha256_file(run)[:12]))
                else:
                    passes += 1
                for c in cases:
                    if not os.path.exists(c["out"]):
                        fails.append("%s, case %s: no %s" % (tag, c["name"], os.path.basename(c["out"]))); continue
                    code, out, err = adapter_run(adapter, fdir, c["in"], c["args"])
                    want = canonical(open(c["out"], encoding="utf-8").read())
                    got = canonical(out)
                    if code != 0:
                        fails.append("%s, case %s: exit %s (%s)" % (tag, c["name"], code, err.strip()[-160:]))
                    elif got != want:
                        at = next((i for i, (a, b) in enumerate(zip(got, want)) if a != b), min(len(got), len(want)))
                        fails.append("%s, case %s: output differs from %s at line %d (%d lines, expected %d)"
                                     % (tag, c["name"], os.path.basename(c["out"]), at + 1, len(got), len(want)))
                    else:
                        passes += 1
                args = cases[0]["args"] if cases else []
                for label, path in paths.items():
                    code, out, err = adapter_run(adapter, fdir, path, args)
                    if code != 0:
                        fails.append("%s: fails on %s (exit %s: %s)" % (tag, label, code, err.strip()[-160:]))
                    else:
                        passes += 1
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return passes, fails


def selftest():
    tmp = tempfile.mkdtemp(prefix="epitrellis-conformance-self-")
    try:
        fdir = os.path.join(tmp, "functions")
        shutil.copytree(os.path.join(ROOT, "functions"), fdir, symlinks=True)
        target = None
        for name in sorted(os.listdir(fdir)):
            c = cases_of(os.path.join(fdir, name))
            if c:
                target = (name, c[0]); break
        if not target:
            print("conformance selftest FAILED: no function carries a case"); return 1
        name, case = target
        with open(case["out"], "a", encoding="utf-8") as f:
            f.write(json.dumps({"planted": "a line no function printed"}) + "\n")
        _, fails = suite(fdir)
        named = [f for f in fails if f.startswith("%s on native, case %s:" % (name, case["name"]))]
        ok = len(fails) == 1 and len(named) == 1
        print("conformance selftest %s: a planted wrong %s %s"
              % ("passed" if ok else "FAILED", os.path.relpath(case["out"], tmp),
                 "fails naming its case" if ok else "gave %r" % fails))
        return 0 if ok else 1
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def main(argv):
    if "--selftest" in argv:
        return selftest()
    fdir = argv[argv.index("--functions") + 1] if "--functions" in argv else os.path.join(ROOT, "functions")
    passes, fails = suite(fdir)
    if fails:
        print("CONFORMANCE FAILED (%d passed)\n" % passes)
        for f in fails: print("  " + f)
        return 1
    print("conformance passed: %d checks over the functions in %s" % (passes, os.path.relpath(fdir, ROOT)))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
