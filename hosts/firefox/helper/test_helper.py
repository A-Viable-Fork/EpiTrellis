#!/usr/bin/env python3
"""
Test for the native messaging helper, with synthetic frames only.

License: Apache-2.0

Run: python3 hosts/firefox/helper/test_helper.py

Starts helper.py as Firefox would, writes framed requests to its stdin and
reads framed replies from its stdout. The events come from
fixtures/synthetic/journal.ndjson; no real journal is read. Provisional path,
like the helper: hosts/firefox/'s inner layout is not ruled.
"""

import io
import json
import os
import struct
import subprocess
import sys

sys.dont_write_bytecode = True  # leave no __pycache__ beside the helper or the kernel

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
HELPER = os.path.join(HERE, "helper.py")
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(ROOT, "kernel"))

import helper  # noqa: E402
import loader  # noqa: E402

HEADER = struct.Struct("=I")
fails = []


def check(cond, msg):
    print(("  ok   " if cond else " FAIL  ") + msg)
    if not cond:
        fails.append(msg)


def frame(obj=None, raw=None):
    body = raw if raw is not None else json.dumps(obj).encode("utf-8")
    return HEADER.pack(len(body)) + body


def replies(data):
    out, i = [], 0
    while i < len(data):
        (n,) = HEADER.unpack(data[i:i + 4])
        out.append(json.loads(data[i + 4:i + 4 + n].decode("utf-8")))
        i += 4 + n
    return out


def talk(payload, env_extra=None):
    env = dict(os.environ)
    env["PYTHONDONTWRITEBYTECODE"] = "1"
    env.update(env_extra or {})
    proc = subprocess.run([sys.executable, HELPER], input=payload,
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                          timeout=120, env=env)
    return proc.returncode, replies(proc.stdout), proc.stderr.decode("utf-8", "replace")


events = [json.loads(l) for l in open(os.path.join(ROOT, "fixtures", "synthetic", "journal.ndjson")) if l.strip()]
check(events and all(e.get("synthetic") is True for e in events), "events come from the synthetic journal (%d lines)" % len(events))

fns = loader.discover()
name = "recent" if "recent" in fns else sorted(fns)[0]

payload = b"".join([
    frame({"op": "list", "id": 1}),
    frame({"op": "run", "name": name, "events": events, "args": [], "id": 2}),
    frame({"op": "run", "name": "no-such-function", "events": [], "id": 3}),
    frame({"op": "teleport", "id": 4}),
    frame(raw=b"{not json"),
    frame(raw=b"\xff\xfe"),
    frame(["a", "list"]),
    frame({"op": "run", "name": name, "events": "nope", "id": 8}),
    frame({"op": "list", "id": 9, "unknown_field": True}),
])
code, rs, err = talk(payload)
check(code == 0, "helper exits 0 at a clean end of input (stderr: %r)" % err[:200])
check(len(rs) == 9, "one reply per request (%d)" % len(rs))
if len(rs) == 9:
    expect = [{"name": f["name"], "hash": f["hash"], "license": f["license"], "source": f["source"]} for f in fns.values()]
    check(rs[0] == {"ok": True, "functions": expect, "id": 1}, "list answers with discover(), as loader.py list prints it")
    direct = loader.invoke(fns[name], events, [])
    check(rs[1].get("id") == 2 and rs[1].get("result") == direct and rs[1].get("ok") == direct["ok"],
          "run %s answers with what invoke() returns for the same events" % name)
    check(rs[2] == {"ok": False, "error": "unknown function", "name": "no-such-function", "id": 3}, "an unknown function is refused by name")
    check(rs[3] == {"ok": False, "error": "unknown op", "op": "teleport", "id": 4}, "an unknown op is refused")
    check(rs[4] == {"ok": False, "error": "request is not UTF-8 JSON"}, "malformed JSON is answered, not fatal")
    check(rs[5] == {"ok": False, "error": "request is not UTF-8 JSON"}, "bytes that are not UTF-8 are answered, not fatal")
    check(rs[6] == {"ok": False, "error": "request must be a JSON object"}, "a JSON value that is not an object is refused")
    check(rs[7] == {"ok": False, "error": "events must be a list", "id": 8}, "events that are not a list are refused")
    check(rs[8].get("ok") is True and rs[8].get("id") == 9, "an unknown field in a request is tolerated")

# an oversized request is read through and refused, and the next request still works
small = 1000
code, rs, _ = talk(frame({"op": "run", "name": name, "events": events}) + frame({"op": "list", "id": "after"}),
                   {"EPITRELLIS_HELPER_MAX_REQUEST": str(small)})
check(code == 0 and len(rs) == 2, "an oversized request gets one reply and the stream stays framed")
if len(rs) == 2:
    check(rs[0].get("error") == "request too large" and rs[0].get("limit") == small and rs[0].get("size") > small,
          "the refusal names the size and the limit")
    check(rs[1].get("ok") is True and rs[1].get("id") == "after", "the request after it is answered")

# a reply over Firefox's 1 MB limit is replaced by an error reply
big = {"ok": True, "id": 7, "blob": "x" * (helper.MAX_REPLY + 1)}
out = helper.encode_frame(big)
(n,) = HEADER.unpack(out[:4])
r = json.loads(out[4:4 + n])
check(n <= helper.MAX_REPLY and r == {"ok": False, "error": "reply too large", "size": len(json.dumps(big, separators=(",", ":"))), "limit": helper.MAX_REPLY, "id": 7},
      "a reply over %d bytes becomes an error naming its size" % helper.MAX_REPLY)
fits = {"ok": True, "blob": "x" * (helper.MAX_REPLY - 100)}
check(len(helper.encode_frame(fits)) - 4 <= helper.MAX_REPLY and json.loads(helper.encode_frame(fits)[4:])["ok"], "a reply just under the limit is sent as is")

# truncated input ends the helper with a non-zero code and no reply
code, rs, _ = talk(HEADER.pack(50) + b"{}")
check(code == 1 and rs == [], "input that stops partway through a message ends the helper with code 1")

# the framing reads a header split across reads
class Trickle(io.RawIOBase):
    def __init__(self, data): self.data = data
    def readable(self): return True
    def read(self, n=-1):
        if not self.data: return b""
        b, self.data = self.data[:1], self.data[1:]
        return b
check(helper.read_frame(Trickle(frame({"op": "list"}))) == b'{"op": "list"}', "a frame arriving one byte at a time is reassembled")

if fails:
    print("\nHELPER TEST FAILED (%d)" % len(fails))
    sys.exit(1)
print("\nhelper test passed")
