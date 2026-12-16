// SPDX-License-Identifier: Apache-2.0
// License: Apache-2.0
//
// JavaScript port of referent_key and capability_reason from probe/probe.py.
//
// Provisional path: ports/js/ is a working location. Where JavaScript ports
// live is the owner's decision on folder layout, so this file may move.
//
// The target is the Python 3.11 behaviour of probe.py, including the three
// fixture cases marked "defect" in fixtures/synthetic/normalization.json. Those
// defects are reproduced on purpose: a port that silently fixed them would
// produce keys that do not join with keys the probe has already written.
// Python 3.13 changed urllib.parse.urlunsplit so that "not a url" no longer
// gains "//"; this port follows 3.11, which is what the parity check passes on.
//
// To match Python byte for byte, the parts of urllib.parse that referent_key
// touches are ported here as well: urlsplit (with its netloc checks),
// parse_qsl with keep_blank_values, urlencode with quote_plus, and urlunsplit.
// Known gaps: NFKC normalization uses the JavaScript engine's Unicode tables,
// which can be newer than Python's; a lone surrogate in a query value throws a
// TypeError here, where Python raises UnicodeEncodeError. Neither occurs in
// the fixtures. This module has no dependencies.

export const NOISE_PARAMS = new Set([
  "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content",
  "utm_id", "utm_name", "utm_reader", "utm_brand", "utm_social",
  "fbclid", "gclid", "dclid", "gbraid", "wbraid", "msclkid", "twclid",
  "igshid", "igsh", "ttclid", "yclid", "mc_cid", "mc_eid",
  "ref", "ref_src", "ref_url", "referrer", "source", "si", "is", "feature",
  "app", "pp", "pli", "usp", "s", "t", "cmpid", "smid", "spref", "share_id",
  "sh", "_branch_match_id", "_bhlid", "rdt", "cvid", "ocid",
]);

export const CAPABILITY_PATTERNS = [
  [/claude\.ai\/share\//i, "Claude share link"],
  [/docs\.google\.com\/[a-z]+\/(?:u\/\d+\/)?d\//i, "Google Docs unlisted document"],
  [/drive\.google\.com\/(?:u\/\d+\/)?(file\/d\/|drive\/folders\/)/i, "Google Drive unlisted item"],
  [/reddit\.com\/r\/[^\/\s]+\/s\//i, "Reddit share shortlink"],
  [/dropbox\.com\/(s|scl)\//i, "Dropbox share link"],
  [/[?&](token|auth|key|secret)=[A-Za-z0-9_-]{10,}/i, "URL carrying a token"],
];

// Python's re.IGNORECASE also folds a few non-ASCII letters (for example the
// Kelvin sign matches "k"). JavaScript's /i without /u does not. The patterns
// above are ASCII, so the difference only shows for such look-alike letters.

export function capability_reason(url) {
  const text = url || "";
  for (const [pattern, reason] of CAPABILITY_PATTERNS) {
    if (pattern.test(text)) return reason;
  }
  return null;
}

class PyValueError extends Error {}

// ---- urlsplit, as in CPython 3.11.18 ----

const C0_OR_SPACE = /^[\u0000- ]+/;
const SCHEME_CHARS = new Set(
  "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+-.");
const USES_NETLOC = new Set(["", "ftp", "http", "gopher", "nntp", "telnet",
  "imap", "wais", "file", "mms", "https", "shttp", "snews", "prospero",
  "rtsp", "rtsps", "rtspu", "rsync", "svn", "svn+ssh", "sftp", "nfs", "git",
  "git+ssh", "ws", "wss"]);

function isAsciiAlpha(ch) {
  return /^[A-Za-z]$/.test(ch);
}

function partition(s, sep) {
  const i = s.indexOf(sep);
  return i < 0 ? [s, "", ""] : [s.slice(0, i), sep, s.slice(i + sep.length)];
}

function rpartition(s, sep) {
  const i = s.lastIndexOf(sep);
  return i < 0 ? ["", "", s] : [s.slice(0, i), sep, s.slice(i + sep.length)];
}

function splitnetloc(url, start) {
  let delim = url.length;
  for (const c of "/?#") {
    const w = url.indexOf(c, start);
    if (w >= 0) delim = Math.min(delim, w);
  }
  return [url.slice(start, delim), url.slice(delim)];
}

function isAscii(s) {
  return /^[\u0000-\u007f]*$/.test(s);
}

function checknetloc(netloc) {
  if (!netloc || isAscii(netloc)) return;
  const n = netloc.replaceAll("@", "").replaceAll(":", "")
    .replaceAll("#", "").replaceAll("?", "");
  const n2 = n.normalize("NFKC");
  if (n === n2) return;
  for (const c of "/?#@:") {
    if (n2.includes(c)) {
      throw new PyValueError("netloc contains invalid characters under NFKC normalization");
    }
  }
}

// ipaddress.IPv4Address string parsing (3.11: no leading zeros).
function parseIPv4(s) {
  if (!s || s.includes("/")) throw new PyValueError("bad IPv4");
  const octets = s.split(".");
  if (octets.length !== 4) throw new PyValueError("bad IPv4");
  let value = 0;
  for (const o of octets) {
    if (!o || !/^[0-9]+$/.test(o) || o.length > 3) throw new PyValueError("bad octet");
    if (o !== "0" && o[0] === "0") throw new PyValueError("leading zero");
    const n = parseInt(o, 10);
    if (n > 255) throw new PyValueError("octet over 255");
    value = value * 256 + n;
  }
  return value;
}

function parseHextet(h) {
  if (!/^[0-9A-Fa-f]*$/.test(h) || h.length > 4 || h.length === 0) {
    throw new PyValueError("bad hextet");
  }
}

// ipaddress.IPv6Address string parsing, including a %scope suffix.
function parseIPv6(s) {
  if (s.includes("/")) throw new PyValueError("bad IPv6");
  let [addr, sep, scope] = partition(s, "%");
  if (sep && (!scope || scope.includes("%"))) throw new PyValueError("bad scope");
  if (!addr) throw new PyValueError("empty");
  let parts = addr.split(":");
  if (parts.length < 3) throw new PyValueError("too few parts");
  if (parts[parts.length - 1].includes(".")) {
    const v4 = parseIPv4(parts.pop());
    parts.push(Math.floor(v4 / 65536).toString(16));
    parts.push((v4 % 65536).toString(16));
  }
  if (parts.length > 9) throw new PyValueError("too many parts");
  let skip = null;
  for (let i = 1; i < parts.length - 1; i++) {
    if (!parts[i]) {
      if (skip !== null) throw new PyValueError("more than one ::");
      skip = i;
    }
  }
  let hi, lo;
  if (skip !== null) {
    hi = skip;
    lo = parts.length - skip - 1;
    if (!parts[0]) { hi -= 1; if (hi) throw new PyValueError("leading :"); }
    if (!parts[parts.length - 1]) { lo -= 1; if (lo) throw new PyValueError("trailing :"); }
    if (8 - (hi + lo) < 1) throw new PyValueError(":: covers nothing");
  } else {
    if (parts.length !== 8) throw new PyValueError("need 8 parts");
    if (!parts[0] || !parts[parts.length - 1]) throw new PyValueError("edge colon");
    hi = parts.length;
    lo = 0;
  }
  for (let i = 0; i < hi; i++) parseHextet(parts[i]);
  for (let i = parts.length - lo; i < parts.length; i++) parseHextet(parts[i]);
}

function checkBracketedHost(hostname) {
  if (hostname.startsWith("v")) {
    if (!/^v[a-fA-F0-9]+\.[^\n]+$/.test(hostname)) {
      throw new PyValueError("IPvFuture address is invalid");
    }
    return;
  }
  let isV4 = true;
  try { parseIPv4(hostname); } catch { isV4 = false; }
  if (isV4) throw new PyValueError("An IPv4 address cannot be in brackets");
  parseIPv6(hostname);
}

function checkBracketedNetloc(netloc) {
  const hostAndPort = rpartition(netloc, "@")[2];
  const [before, open, bracketed] = partition(hostAndPort, "[");
  let hostname;
  if (open) {
    if (before) throw new PyValueError("Invalid IPv6 URL");
    let port;
    [hostname, , port] = partition(bracketed, "]");
    if (port && !port.startsWith(":")) throw new PyValueError("Invalid IPv6 URL");
  } else {
    hostname = partition(hostAndPort, ":")[0];
  }
  checkBracketedHost(hostname);
}

export function urlsplit(input) {
  let url = String(input).replace(C0_OR_SPACE, "");
  url = url.replace(/[\t\r\n]/g, "");
  let scheme = "", netloc = "", query = "", fragment = "";
  const i = url.indexOf(":");
  if (i > 0 && isAsciiAlpha(url[0])) {
    let ok = true;
    for (const c of url.slice(0, i)) {
      if (!SCHEME_CHARS.has(c)) { ok = false; break; }
    }
    if (ok) { scheme = url.slice(0, i).toLowerCase(); url = url.slice(i + 1); }
  }
  if (url.slice(0, 2) === "//") {
    [netloc, url] = splitnetloc(url, 2);
    const o = netloc.includes("["), c = netloc.includes("]");
    if (o !== c) throw new PyValueError("Invalid IPv6 URL");
    if (o && c) checkBracketedNetloc(netloc);
  }
  if (url.includes("#")) [url, , fragment] = partition(url, "#");
  if (url.includes("?")) [url, , query] = partition(url, "?");
  checknetloc(netloc);
  return { scheme, netloc, path: url, query, fragment };
}

// ---- urlunsplit, as in CPython 3.11 (before the 3.13 change) ----

export function urlunsplit(scheme, netloc, url, query, fragment) {
  if (netloc || (scheme && USES_NETLOC.has(scheme)) || url.slice(0, 2) === "//") {
    if (url && url[0] !== "/") url = "/" + url;
    url = "//" + (netloc || "") + url;
  }
  if (scheme) url = scheme + ":" + url;
  if (query) url = url + "?" + query;
  if (fragment) url = url + "#" + fragment;
  return url;
}

// ---- unquote with errors='replace', unquote_plus, parse_qsl ----

const HEX2 = /^[0-9A-Fa-f]{2}/;
const utf8 = new TextEncoder();
const utf8Replace = new TextDecoder("utf-8", { fatal: false, ignoreBOM: true });

function unquoteToBytes(ascii) {
  // ascii holds only code points below 128, so each is one byte.
  const bits = ascii.split("%");
  const out = [];
  for (const ch of bits[0]) out.push(ch.charCodeAt(0));
  for (const item of bits.slice(1)) {
    if (HEX2.test(item)) {
      out.push(parseInt(item.slice(0, 2), 16));
      for (const ch of item.slice(2)) out.push(ch.charCodeAt(0));
    } else {
      out.push(0x25);
      for (const ch of item) out.push(ch.charCodeAt(0));
    }
  }
  return Uint8Array.from(out);
}

export function unquote(s) {
  if (!s.includes("%")) return s;
  // Python splits on runs of ASCII and leaves everything else untouched.
  return s.replace(/[\u0000-\u007f]+/g, (run) => utf8Replace.decode(unquoteToBytes(run)));
}

function unquotePlus(s) {
  return unquote(s.replaceAll("+", " "));
}

export function parse_qsl_keep_blank(qs) {
  if (!qs) return [];
  const r = [];
  for (const nv of qs.split("&")) {
    if (!nv) continue;
    const [name, , value] = partition(nv, "=");
    r.push([unquotePlus(name), unquotePlus(value)]);
  }
  return r;
}

// ---- quote_plus and urlencode ----

const ALWAYS_SAFE = new Set(
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_.-~");

function quote(s, extraSafe) {
  if (!s) return s;
  if (!s.isWellFormed()) {
    throw new TypeError("lone surrogate cannot be encoded as UTF-8");
  }
  let out = "";
  for (const b of utf8.encode(s)) {
    const ch = String.fromCharCode(b);
    if (b < 128 && (ALWAYS_SAFE.has(ch) || extraSafe.includes(ch))) out += ch;
    else out += "%" + b.toString(16).toUpperCase().padStart(2, "0");
  }
  return out;
}

export function quote_plus(s) {
  if (!s.includes(" ")) return quote(s, "");
  return quote(s, " ").replaceAll(" ", "+");
}

export function urlencode(pairs) {
  return pairs.map(([k, v]) => quote_plus(k) + "=" + quote_plus(v)).join("&");
}

// Python compares strings by code point; JavaScript's default compares UTF-16
// code units, which disagree once a character lies outside the BMP.
function cmpCodePoints(a, b) {
  const ia = a[Symbol.iterator](), ib = b[Symbol.iterator]();
  for (;;) {
    const x = ia.next(), y = ib.next();
    if (x.done || y.done) return x.done === y.done ? 0 : (x.done ? -1 : 1);
    const cx = x.value.codePointAt(0), cy = y.value.codePointAt(0);
    if (cx !== cy) return cx < cy ? -1 : 1;
  }
}

function cmpPairs(p, q) {
  return cmpCodePoints(p[0], q[0]) || cmpCodePoints(p[1], q[1]);
}

// Python str.lower() and String.prototype.toLowerCase() agree for the
// characters a host or a query key normally holds.

export function referent_key(url) {
  let u;
  try {
    u = urlsplit(url);
  } catch (e) {
    if (e instanceof PyValueError) return url;
    throw e;
  }
  // A string with no host is not an address, so it has no key, as in both
  // Python copies [ruling: the owner, 2026-12-16].
  if (!u.netloc) return null;
  const scheme = "https";
  let host = (u.netloc || "").toLowerCase();
  if (host.startsWith("www.")) host = host.slice(4);
  if (host.startsWith("m.") || host.startsWith("mobile.")) {
    host = host.slice(host.indexOf(".") + 1);
  }
  host = host.replace(/:(80|443)$/, "");
  const path = u.path.replace(/\/+$/, "") || "/";
  const pairs = parse_qsl_keep_blank(u.query)
    .filter(([k]) => !NOISE_PARAMS.has(k.toLowerCase()))
    .sort(cmpPairs);
  const q = urlencode(pairs);
  return urlunsplit(scheme, host, path, q, "");
}
