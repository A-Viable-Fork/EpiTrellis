#!/usr/bin/env python3
"""
Native messaging helper for the Firefox host.

License: Apache-2.0

Provisional path: hosts/firefox/ is where the owner ruled the Firefox host
lives, but its inner layout is not ruled, so this file may move.

Firefox starts this program and talks to it over stdin and stdout. Each
message, both ways, is a 32-bit length in the machine's native byte order
followed by that many bytes of UTF-8 JSON. The helper answers two requests
and hands everything else back as an error:

    {"op": "list"}
        -> {"ok": true, "functions": [{"name", "hash", "license", "source"}]}
           the same fields `kernel/loader.py list` prints, from discover().
    {"op": "run", "name": ..., "events": [...], "args": [...]}
        -> {"ok": ..., "result": <what kernel/loader.py invoke() returned>}

If a request carries an "id", the reply echoes it, so an extension can match
replies to requests. That echo is this helper's proposal, not part of any
ruled contract.

Size limits. MDN's Native messaging page (read 2026-12-16,
https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Native_messaging)
gives the maximum size of a single message from the application as 1 MB and
of a message sent to the application as 4 GB. A reply larger than 1 MB is
therefore never sent: the helper sends a short error naming the size and the
limit instead. MDN does not say whether 1 MB means 1,000,000 or 1,048,576
bytes, so the helper uses the smaller, 1,000,000 (inferred as the safe
reading). Incoming messages are capped well below 4 GB, at 64 MiB by
default, because the helper holds a whole message in memory; that cap is this
helper's own choice and is a proposal, not a Firefox limit. An oversized
incoming message is read through and discarded so the stream stays framed,
and the helper answers it with an error and carries on.

No dependencies beyond the Python standard library, like the kernel.
"""

import json
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
sys.path.insert(0, os.path.join(ROOT, "kernel"))

import loader  # noqa: E402  (kernel/loader.py, found by path, not installed)

HEADER = struct.Struct("=I")   # native byte order, standard 4-byte size
MAX_REPLY = 1_000_000          # Firefox's limit on a message from the app (MDN, read 2026-12-16)
MAX_REQUEST = int(os.environ.get("EPITRELLIS_HELPER_MAX_REQUEST", 64 * 1024 * 1024))
CHUNK = 1 << 16


class Oversized(Exception):
    def __init__(self, size, limit):
        super().__init__("message of %d bytes exceeds the %d-byte limit" % (size, limit))
        self.size = size
        self.limit = limit


def _read_exact(stream, n):
    buf = bytearray()
    while len(buf) < n:
        chunk = stream.read(n - len(buf))
        if not chunk:
            return None
        buf.extend(chunk)
    return bytes(buf)


def read_frame(stream, limit=None):
    """Return the next message's raw bytes, None at a clean end of input.
    Raises Oversized after discarding a message longer than limit, and
    EOFError if the input stops partway through a message."""
    limit = MAX_REQUEST if limit is None else limit
    head = stream.read(HEADER.size)
    if not head:
        return None
    if len(head) < HEADER.size:
        rest = _read_exact(stream, HEADER.size - len(head))
        if rest is None:
            raise EOFError("input ended inside a length header")
        head += rest
    (size,) = HEADER.unpack(head)
    if size > limit:
        left = size
        while left:
            got = stream.read(min(CHUNK, left))
            if not got:
                raise EOFError("input ended inside an oversized message")
            left -= len(got)
        raise Oversized(size, limit)
    body = _read_exact(stream, size)
    if body is None:
        raise EOFError("input ended inside a message")
    return body


def encode_frame(obj, limit=MAX_REPLY):
    """Frame a reply. A reply over the limit becomes a short error reply,
    because Firefox would refuse the real one."""
    body = json.dumps(obj, separators=(",", ":")).encode("utf-8")
    if len(body) > limit:
        err = {"ok": False, "error": "reply too large",
               "size": len(body), "limit": limit}
        if isinstance(obj, dict) and "id" in obj:
            err["id"] = obj["id"]
        body = json.dumps(err, separators=(",", ":")).encode("utf-8")
    return HEADER.pack(len(body)) + body


def handle(request):
    """Answer one decoded request with one reply object."""
    if not isinstance(request, dict):
        return {"ok": False, "error": "request must be a JSON object"}
    op = request.get("op")
    if op == "list":
        fns = loader.discover()
        reply = {"ok": True, "functions": [
            {"name": f["name"], "hash": f["hash"],
             "license": f["license"], "source": f["source"]}
            for f in fns.values()]}
    elif op == "run":
        name = request.get("name")
        events = request.get("events", [])
        args = request.get("args", [])
        fns = loader.discover()
        if not isinstance(name, str) or name not in fns:
            reply = {"ok": False, "error": "unknown function", "name": name}
        elif not isinstance(events, list):
            reply = {"ok": False, "error": "events must be a list"}
        elif not isinstance(args, list) or not all(isinstance(a, str) for a in args):
            reply = {"ok": False, "error": "args must be a list of strings"}
        else:
            result = loader.invoke(fns[name], events, args)
            reply = {"ok": bool(result.get("ok")), "result": result}
    else:
        reply = {"ok": False, "error": "unknown op", "op": op}
    if "id" in request:
        reply["id"] = request["id"]
    return reply


def serve(stdin, stdout, limit=None):
    while True:
        try:
            body = read_frame(stdin, limit)
        except Oversized as e:
            reply = {"ok": False, "error": "request too large",
                     "size": e.size, "limit": e.limit}
        except EOFError:
            return 1
        else:
            if body is None:
                return 0
            try:
                request = json.loads(body.decode("utf-8"))
            except (UnicodeDecodeError, ValueError):
                reply = {"ok": False, "error": "request is not UTF-8 JSON"}
            else:
                reply = handle(request)
        stdout.write(encode_frame(reply))
        stdout.flush()


if __name__ == "__main__":
    sys.exit(serve(sys.stdin.buffer, sys.stdout.buffer))
