// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// Reads a worked case exported by epistack's build/export-ndjson.mjs (format epistack-case-ndjson/1, the
// shape the owner ruled 2026-12-16): a header line with the format and each store's state_hash, then one
// line per claim and one per link. Nothing here computes, adjusts or ranks a grade: each claim's
// earned_grade is shown exactly as epistack's kernel computed it in that case's build.
//
//   FORMAT                                   "epistack-case-ndjson/1"
//   readCase(text) -> { header, claims, links, skipped }
//       refuses a first line that is not this format's header, and a claim or link missing a field;
//       counts lines of an unknown event type in `skipped` and keeps going
//   byKind(claims) -> [[kind, [claim]]]      kinds in the order they first appear
//   claimMeta(claim) -> string               the line the page shows under a statement: the earned grade
//                                            as epistack printed it, and the store
//   linksOf(caseData, identity) -> { outgoing: [{ link, other }], incoming: [{ link, other }] }

export const FORMAT = "epistack-case-ndjson/1";
const CLAIM_FIELDS = ["identity", "statement", "kind", "earned_grade", "store"];
const LINK_FIELDS = ["from_identity", "to_identity", "link_kind"];

export function readCase(text) {
  const lines = String(text).split("\n").filter((l) => l.trim() !== "");
  if (!lines.length) throw new Error("case: the file is empty");
  const header = JSON.parse(lines[0]);
  if (!header || header.event !== "export_header" || header.format !== FORMAT) {
    throw new Error(`case: the first line is not a ${FORMAT} header`);
  }
  if (!Array.isArray(header.stores)) throw new Error("case: the header lists no stores");
  const claims = [];
  const links = [];
  let skipped = 0;
  lines.slice(1).forEach((line, i) => {
    const row = JSON.parse(line);
    const where = `case line ${i + 2}`;
    if (row.event === "claim") {
      for (const k of CLAIM_FIELDS) if (typeof row[k] !== "string" || !row[k]) throw new Error(`${where}: claim without ${k}`);
      claims.push(row);
    } else if (row.event === "link") {
      for (const k of LINK_FIELDS) if (typeof row[k] !== "string" || !row[k]) throw new Error(`${where}: link without ${k}`);
      links.push(row);
    } else {
      skipped += 1;
    }
  });
  return { header, claims, links, skipped };
}

export function byKind(claims) {
  const groups = new Map();
  for (const c of claims) {
    if (!groups.has(c.kind)) groups.set(c.kind, []);
    groups.get(c.kind).push(c);
  }
  return [...groups.entries()];
}

export function linksOf(caseData, identity) {
  const byId = new Map(caseData.claims.map((c) => [c.identity, c]));
  return {
    outgoing: caseData.links.filter((l) => l.from_identity === identity).map((link) => ({ link, other: byId.get(link.to_identity) || null })),
    incoming: caseData.links.filter((l) => l.to_identity === identity).map((link) => ({ link, other: byId.get(link.from_identity) || null })),
  };
}

export function claimMeta(claim) {
  return `Earned grade: ${claim.earned_grade} · store ${claim.store}`;
}
