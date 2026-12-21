// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// A function's optional contract header, read the way kernel/loader.py's read_header reads it (ruled
// 2026-12-16, docs/design/firefox-host-proposals-v0.1.md, P3): a comment block inside `run` that starts
// with a comment line `epitrellis:` (marker `#` or `//`). Being inside `run`, the header is covered by the
// function's hash, so it cannot change while the identity stays the same.
//
//   readHeader(text) -> { fields, problems }
//
// Lines after the start line that use the same marker are read as `key: value` until the block ends: a
// line with another marker, a blank comment line, or code. consumes, emits, egress and runtimes split on
// commas, and the word `none` gives an empty list; slot and model stay strings. An unknown key, a repeated
// key or a line without `key: value` is a problem and is left out of fields. No header gives
// { fields: {}, problems: [] }. This is a copy of the Python reader, not an import of it; the test
// (scripts/test-contracts.mjs) runs both on the same inputs so the two cannot drift apart in silence.

export const HEADER_FIELDS = ["slot", "consumes", "emits", "egress", "model", "runtimes"];
export const HEADER_LISTS = ["consumes", "emits", "egress", "runtimes"];

// Python's str.strip() with no argument strips Unicode whitespace, as String.prototype.trim does.
const strip = (s) => s.trim();

// Python's repr of a str, which the Python reader puts in its problem texts: single quotes unless the text
// holds a single quote and no double quote. Printable text only; a header line holds no control characters.
export function pyRepr(s) {
  const q = s.includes("'") && !s.includes('"') ? '"' : "'";
  return q + s.replace(/\\/g, "\\\\").split(q).join(`\\${q}`) + q;
}

export function readHeader(text) {
  const lines = String(text).split(/\r\n|\r|\n/);
  if (lines.length && lines[lines.length - 1] === "") lines.pop();
  let start = -1;
  let marker = null;
  for (let i = 0; i < lines.length && start < 0; i++) {
    const s = strip(lines[i]);
    for (const m of ["#", "//"]) {
      if (s.startsWith(m) && strip(s.slice(m.length)) === "epitrellis:") { start = i; marker = m; break; }
    }
  }
  if (start < 0) return { fields: {}, problems: [] };
  const fields = {};
  const problems = [];
  for (const raw of lines.slice(start + 1)) {
    const s = strip(raw);
    if (!s.startsWith(marker) || (marker === "#" && s.startsWith("#!"))) break;
    const body = strip(s.slice(marker.length));
    if (!body) break;
    const at = body.indexOf(":");
    const key = at < 0 ? body : strip(body.slice(0, at));
    const value = at < 0 ? "" : strip(body.slice(at + 1));
    if (at < 0 || !key || key.includes(" ")) { problems.push(`not key: value: ${pyRepr(body)}`); continue; }
    if (!HEADER_FIELDS.includes(key)) { problems.push(`unknown key ${pyRepr(key)}`); continue; }
    if (Object.prototype.hasOwnProperty.call(fields, key)) { problems.push(`repeated key ${pyRepr(key)}`); continue; }
    if (HEADER_LISTS.includes(key)) {
      const items = value.split(",").map(strip).filter((x) => x);
      fields[key] = items.length === 1 && items[0] === "none" ? [] : items;
    } else {
      fields[key] = value;
    }
  }
  if (!Object.keys(fields).length && !problems.length) problems.push("an epitrellis: line with no fields under it");
  return { fields, problems };
}
