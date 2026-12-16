#!/usr/bin/env python3
"""The contract header is read as ruled, and leaving it out changes nothing.

The owner ruled on 2026-12-16 that a function may carry its contract as a
comment block inside `run` (docs/design/firefox-host-proposals-v0.1.md), so the
hash covers it. kernel/loader.py reads it with read_header and prints it with
`loader.py header <name>`. This check holds four cases, each in a throwaway
folder, so the tree is never touched:

1. a header with every field, in `#` and in `//` comments, reads back exactly;
2. a function with no header reads as {} with no problem, and is discovered and
   hashed the same as before;
3. a malformed block (a line without `key: value`, an unknown key, a repeated
   key, an empty block) is reported, and its good lines still read;
4. a function made by scripts/new-function.py passes scripts/verify-functions.py
   like any other, its header reads back, and its case files exist and are empty.

Every function already in functions/ has no header today; the check confirms
each still reads as {} and that discover() gives the same names and hashes."""
import os, shutil, subprocess, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "kernel"))
import loader

fails = []
def ok(cond, msg):
    print("  %s %s" % ("ok  " if cond else "FAIL", msg))
    if not cond:
        fails.append(msg)

def write(path, text):
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)
    os.chmod(path, 0o755)
    return path

tmp = tempfile.mkdtemp(prefix="epitrellis-header-")

# 1. every field, both comment markers
full = {"slot": "standing", "consumes": ["claim", "link"], "emits": ["standing"],
        "egress": [], "model": "none", "runtimes": ["native", "worker"]}
py = write(os.path.join(tmp, "py-run"), "#!/usr/bin/env python3\n# epitrellis:\n#   slot: standing\n"
           "#   consumes: claim, link\n#   emits: standing\n#   egress: none\n#   model: none\n"
           "#   runtimes: native, worker\nimport sys\n")
js = write(os.path.join(tmp, "js-run"), "#!/usr/bin/env node\n// epitrellis:\n//   slot: standing\n"
           "//   consumes: claim, link\n//   emits: standing\n//   egress: none\n//   model: none\n"
           "//   runtimes: native, worker\n//\n// the block ended at the blank comment line\n")
ok(loader.read_header(py) == (full, []), "a # header with every field reads back exactly")
ok(loader.read_header(js) == (full, []), "a // header with every field reads back exactly, ending at a blank comment line")
eg = write(os.path.join(tmp, "eg-run"), "# epitrellis:\n#   slot: find_support\n#   egress: api.example.test, cache.example.test\n#   model: some-model-1\nx = 1\n")
ok(loader.read_header(eg) == ({"slot": "find_support", "egress": ["api.example.test", "cache.example.test"],
                               "model": "some-model-1"}, []), "egress lists destinations; model stays a string; a code line ends the block")

# 2. no header
bare = write(os.path.join(tmp, "bare-run"), "#!/usr/bin/env python3\n\"\"\"No header here.\"\"\"\nimport sys\n")
ok(loader.read_header(bare) == ({}, []), "a function with no header reads as {} with no problem")
before = {n: f["hash"] for n, f in loader.discover().items()}
ok(all(loader.read_header(f["path"]) == ({}, []) for f in loader.discover().values()),
   "every function in functions/ reads as {} (none carries a header yet)")
ok(before == {n: f["hash"] for n, f in loader.discover().items()}, "discover() gives the same names and hashes after reading headers")

# 3. malformed blocks
bad = write(os.path.join(tmp, "bad-run"), "# epitrellis:\n#   slot: report\n#   this line has no colon\n"
            "#   colour: blue\n#   slot: standing\n#   emits: display\nprint()\n")
fields, problems = loader.read_header(bad)
ok(fields == {"slot": "report", "emits": ["display"]}, "a malformed block keeps its good lines (first slot wins)")
ok(len(problems) == 3 and any("not key: value" in p for p in problems) and any("unknown key 'colour'" in p for p in problems)
   and any("repeated key 'slot'" in p for p in problems), "a malformed block reports the bad line, the unknown key and the repeated key")
empty = write(os.path.join(tmp, "empty-run"), "#!/bin/sh\n# epitrellis:\necho\n")
ok(loader.read_header(empty)[1] == ["an epitrellis: line with no fields under it"], "an empty block is reported")

# 4. a scaffolded function, seen by the function check like any other
home = os.path.join(tmp, "home")
into = os.path.join(home, ".epitrellis", "functions")
os.makedirs(into)
made = subprocess.run([sys.executable, os.path.join(ROOT, "scripts", "new-function.py"), "scaffolded",
                       "--slot", "report", "--consumes", "finding", "--emits", "display", "--into", into],
                      stdin=subprocess.DEVNULL, capture_output=True, text=True)
ok(made.returncode == 0, "new-function.py writes a function (%s)" % (made.stdout.strip() or made.stderr.strip()))
d = os.path.join(into, "scaffolded")
ok(loader.read_header(os.path.join(d, "run")) == ({"slot": "report", "consumes": ["finding"], "emits": ["display"],
                                                   "egress": [], "model": "none", "runtimes": ["native"]}, []),
   "the scaffolded run carries the header it was given")
ok(open(os.path.join(d, "LICENSE")).readline().strip() == "Apache License 2.0", "with no terminal the licence defaults to Apache-2.0")
ok(all(os.path.isfile(os.path.join(d, "cases", c)) and os.path.getsize(os.path.join(d, "cases", c)) == 0
       for c in ("empty.in.ndjson", "empty.out.ndjson")), "one empty case is written under cases/")
again = subprocess.run([sys.executable, os.path.join(ROOT, "scripts", "new-function.py"), "scaffolded", "--slot", "report",
                        "--into", into], stdin=subprocess.DEVNULL, capture_output=True, text=True)
ok(again.returncode == 1, "an existing folder is never overwritten")
env = dict(os.environ, HOME=home)
check = subprocess.run([sys.executable, os.path.join(ROOT, "scripts", "verify-functions.py")], env=env,
                       capture_output=True, text=True)
seen = [l for l in check.stdout.splitlines() if l.strip().startswith("scaffolded")]
ok(check.returncode == 0 and len(seen) == 1 and " ok " in seen[0],
   "verify-functions.py discovers and passes the scaffolded function like any other")
run = subprocess.run([os.path.join(d, "run")], input="", capture_output=True, text=True)
ok(run.returncode == 0 and run.stdout == "", "the scaffolded function prints nothing for the empty case")

shutil.rmtree(tmp, ignore_errors=True)
if fails:
    print("\nHEADER CHECK FAILED (%d)" % len(fails)); sys.exit(1)
print("\nheader check passed")
