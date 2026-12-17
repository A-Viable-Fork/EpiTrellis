// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// What the background answers by runtime message. Only the extension's own pages may ask: a message from
// a content script, from another extension or from a web page gets no answer, so a page the person is
// reading cannot write into or read out of the journal.
//
//   makeHandler({ journal, extensionId, extensionOrigin }) -> (message, sender) -> Promise | undefined
//
//   { type: "journal/append", event }   -> { ok: true, seq } | { ok: false, error }
//   { type: "journal/read" }            -> { ok: true, events }
//   { type: "journal/count" }           -> { ok: true, count }
//
// Returning undefined means "not answered here", which leaves the message to any other listener.

export function fromOwnPage(sender, extensionId, extensionOrigin) {
  if (!sender || sender.id !== extensionId) return false;
  const url = typeof sender.url === "string" ? sender.url : "";
  return url.startsWith(extensionOrigin);
}

export function makeHandler({ journal, extensionId, extensionOrigin }) {
  return function handle(message, sender) {
    if (!message || typeof message.type !== "string" || !message.type.startsWith("journal/")) return undefined;
    if (!fromOwnPage(sender, extensionId, extensionOrigin)) return undefined;
    const fail = (err) => ({ ok: false, error: String(err && err.message ? err.message : err) });
    if (message.type === "journal/append") {
      return journal.append(message.event).then((seq) => ({ ok: true, seq }), fail);
    }
    if (message.type === "journal/read") {
      return journal.read().then((events) => ({ ok: true, events }), fail);
    }
    if (message.type === "journal/count") {
      return journal.read().then((events) => ({ ok: true, count: events.length }), fail);
    }
    return Promise.resolve({ ok: false, error: `unknown message type ${message.type}` });
  };
}
