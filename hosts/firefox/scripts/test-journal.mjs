// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// Tests the journal store (background/journal.mjs) and the background's message handler
// (background/messages.mjs) against a storage.local stub. Like the real storage.local, the stub
// overwrites a key without complaint; it counts every overwrite, remove and clear, so "append-only" is
// checked by what reached storage, and the store's own refusal is what stops an overwrite.
//
//   node hosts/firefox/scripts/test-journal.mjs      exits non-zero naming each failure

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { HOST } from "./package-files.mjs";
import { createJournal, keyOf, HEAD, PREFIX } from "../background/journal.mjs";
import { makeHandler } from "../background/messages.mjs";

let fails = 0;
const ok = (c, m) => { console.log(`${c ? "  ok  " : " FAIL "} ${m}`); if (!c) fails++; };
const rejects = async (p) => { try { await p; return false; } catch { return true; } };

function stubArea({ failSetOnce = false } = {}) {
  const data = new Map();
  const log = { sets: 0, removes: 0, clears: 0, overwrites: 0 };
  let failNext = failSetOnce;
  const tick = () => new Promise((r) => setTimeout(r, Math.random() * 3));
  return {
    data, log,
    async get(keys) {
      await tick();
      const list = keys === null || keys === undefined ? [...data.keys()] : Array.isArray(keys) ? keys : [keys];
      const out = {};
      for (const k of list) if (data.has(k)) out[k] = structuredClone(data.get(k));
      return out;
    },
    async set(items) {
      await tick();
      if (failNext) { failNext = false; throw new Error("stub: storage full"); }
      for (const k of Object.keys(items)) {
        if (k.startsWith(PREFIX) && k !== HEAD && data.has(k)) log.overwrites++;
      }
      for (const [k, v] of Object.entries(items)) data.set(k, structuredClone(v));
      log.sets++;
    },
    async remove() { log.removes++; },
    async clear() { log.clears++; },
  };
}

// 1. The store has two operations and no third.
{
  const j = createJournal(stubArea());
  ok(JSON.stringify(Object.keys(j)) === '["append","read"]', "the store exposes append and read and nothing else");
  ok(Object.isFrozen(j), "the store object is frozen, so no operation can be added to it");
  const src = readFileSync(join(HOST, "background", "journal.mjs"), "utf8").replace(/\/\/.*$/gm, "");
  ok(!/\.(remove|clear)\s*\(/.test(src), "journal.mjs calls no remove or clear on the storage area");
  ok(!/\b(update|delete|purge|rewrite)\w*\s*[(=:]/i.test(src), "journal.mjs defines no update, delete, purge or rewrite");
}

// 2. Events must carry "event".
{
  const area = stubArea();
  const j = createJournal(area);
  ok(await rejects(j.append({ at: "x" })), 'an event without "event" is refused');
  ok(await rejects(j.append({ event: "" })), 'an empty "event" is refused');
  ok(await rejects(j.append({ event: "   " })), 'a blank "event" is refused');
  ok(await rejects(j.append({ event: 7 })), 'a numeric "event" is refused');
  ok(await rejects(j.append(["capture"])), "an array is refused");
  ok(await rejects(j.append(null)), "null is refused");
  ok(area.log.sets === 0, "nothing refused reached storage");
}

// 3. Appends keep their order, also when they race.
{
  const area = stubArea();
  const j = createJournal(area);
  const seqs = await Promise.all(Array.from({ length: 60 }, (_, i) => j.append({ event: "synthetic", n: i, synthetic: true })));
  ok(JSON.stringify(seqs) === JSON.stringify(Array.from({ length: 60 }, (_, i) => i + 1)), "60 racing appends get sequence numbers 1 to 60 in call order");
  const events = await j.read();
  ok(events.length === 60 && events.every((e, i) => e.n === i), "read returns all 60 in append order");
  ok(area.data.get(HEAD) === 60 && area.data.has(keyOf(60)) && !area.data.has(keyOf(61)), "head and keys agree");
  ok(area.log.overwrites === 0 && area.log.removes === 0 && area.log.clears === 0, "no overwrite, remove or clear reached storage");
}

// 4. The store keeps what JSON keeps and adds nothing; readers get copies.
{
  const j = createJournal(stubArea());
  const original = { event: "capture", at: "2026-12-16T00:00:00Z", note: "x", skip: undefined, fn: () => 1, synthetic: true };
  await j.append(original);
  original.note = "changed after append";
  const [first] = await j.read();
  ok(first.note === "x", "changing the caller's object after append does not change the journal");
  ok(!("skip" in first) && !("fn" in first), "undefined and functions are dropped as JSON drops them");
  ok(JSON.stringify(Object.keys(first)) === '["event","at","note","synthetic"]', "the store adds no field of its own");
  first.note = "changed by a reader";
  const [again] = await j.read();
  ok(again.note === "x", "changing what read returned does not change the journal");
}

// 5. A failed write leaves the journal whole, and the next append still works.
{
  const area = stubArea({ failSetOnce: true });
  const j = createJournal(area);
  ok(await rejects(j.append({ event: "a" })), "a storage failure reaches the caller");
  const seq = await j.append({ event: "b" });
  const events = await j.read();
  ok(seq === 1 && events.length === 1 && events[0].event === "b", "after a failed write the next append takes sequence 1");
}

// 6. A key that already holds an event is never overwritten, even with a lost head.
{
  const area = stubArea();
  area.data.set(keyOf(1), { event: "older" });
  const j = createJournal(area);
  ok(await rejects(j.append({ event: "newer" })), "with the head lost, append refuses rather than overwrite event 1");
  ok(area.data.get(keyOf(1)).event === "older", "event 1 is unchanged");
  ok(area.log.overwrites === 0, "no overwrite reached storage, though storage itself would have allowed it");
}

// 6b. A hole below the head is reported, not hidden.
{
  const area = stubArea();
  const j = createJournal(area);
  for (const n of [1, 2, 3]) await j.append({ event: "synthetic", n, synthetic: true });
  area.data.delete(keyOf(2));
  const events = await j.read();
  ok(events.length === 2 && events[0].n === 1 && events[1].n === 3, "read returns the events that are there, in order");
  ok(Array.isArray(events.missing) && JSON.stringify(events.missing) === "[2]", "read names sequence 2 as missing");
  ok(JSON.stringify(events) === JSON.stringify([events[0], events[1]]), "the missing list does not change how the events serialise");
  const whole = await createJournal(stubArea()).read();
  ok(JSON.stringify(whole.missing) === "[]", "a journal with no hole reports none missing");
  const handle = makeHandler({ journal: j, extensionId: "host@test", extensionOrigin: "moz-extension://0000-test/" });
  const reply = await handle({ type: "journal/read" }, { id: "host@test", url: "moz-extension://0000-test/pages/index.html" });
  ok(reply.ok && JSON.stringify(reply.missing) === "[2]", "the read message passes the missing list on to the page");
  const count = await handle({ type: "journal/count" }, { id: "host@test", url: "moz-extension://0000-test/pages/index.html" });
  ok(count.ok && count.count === 2 && JSON.stringify(count.missing) === "[2]", "the count message counts what is there and names the hole");
}

// 7. An empty journal reads as empty.
{
  const j = createJournal(stubArea());
  const events = await j.read();
  ok(Array.isArray(events) && events.length === 0, "an empty journal reads as []");
}

// 8. Only the extension's own pages are answered.
{
  const j = createJournal(stubArea());
  const extensionId = "host@test";
  const extensionOrigin = "moz-extension://0000-test/";
  const handle = makeHandler({ journal: j, extensionId, extensionOrigin });
  const page = { id: extensionId, url: `${extensionOrigin}pages/index.html`, tab: { id: 1 } };
  const contentScript = { id: extensionId, url: "https://example.test/article", tab: { id: 2 } };
  const otherExtension = { id: "other@test", url: "moz-extension://1111-other/page.html" };

  const appended = await handle({ type: "journal/append", event: { event: "synthetic", synthetic: true } }, page);
  ok(appended && appended.ok && appended.seq === 1, "a page of the extension can append");
  const counted = await handle({ type: "journal/count" }, page);
  ok(counted && counted.ok && counted.count === 1, "a page of the extension can count");
  const read = await handle({ type: "journal/read" }, page);
  ok(read && read.ok && read.events.length === 1, "a page of the extension can read");
  const bad = await handle({ type: "journal/append", event: { nope: 1 } }, page);
  ok(bad && bad.ok === false && /event/.test(bad.error), 'a page gets an error back for an event without "event"');

  ok(handle({ type: "journal/append", event: { event: "x" } }, contentScript) === undefined, "a content script gets no answer for append");
  ok(handle({ type: "journal/read" }, contentScript) === undefined, "a content script gets no answer for read");
  ok(handle({ type: "journal/read" }, otherExtension) === undefined, "another extension gets no answer");
  ok(handle({ type: "journal/read" }, undefined) === undefined, "a message with no sender gets no answer");
  const longerOrigin = { id: extensionId, url: "moz-extension://0000-testX/pages/index.html" };
  const noSlash = makeHandler({ journal: j, extensionId, extensionOrigin: "moz-extension://0000-test" });
  ok(noSlash({ type: "journal/read" }, longerOrigin) === undefined, "a longer origin that starts with the extension's is refused, even with no trailing slash");
  ok(handle({ type: "journal/read" }, { id: extensionId, url: "not a url" }) === undefined, "a sender address that does not parse is refused");
  ok(handle({ type: "journal/read" }, { id: extensionId, url: "moz-extension://9999-other/pages/index.html" }) === undefined, "another moz-extension origin is refused, though URL.origin reads \"null\" for both");
  ok(handle({ type: "something/else" }, page) === undefined, "a message that is not for the journal is left to other listeners");
  ok((await j.read()).length === 1, "nothing a refused sender sent reached the journal");
}

console.log(fails ? `\n${fails} check(s) failed` : "\njournal tests pass");
process.exit(fails ? 1 : 0);
