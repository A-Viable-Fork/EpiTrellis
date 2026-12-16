// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// The background half of selection capture (content/selection.js). It answers one message type,
// "capture/selection", and only from the extension's own content script in a tab's top frame.
//
//   makeCaptureHandler({ journal, extensionId, newId, now }) -> (message, sender) -> Promise | undefined
//
// The page's address is the one the browser reports for the sender (sender.url); an address inside the
// message is ignored, so a page cannot have a capture filed under another address. The address goes
// through the address port (referent.mjs): referent_key gives the stable key, or null for a string with
// no host, and capability_reason says when the address itself may be the access, as the probe does.
//
// The event appended:
//   { event: "capture", capture_id, at, method: "selection", url_count: 1, url, referent_key,
//     capability, text, text_truncated }
// "capture", capture_id, at, method and url_count are the probe's capture fields; the rest are added
// fields, which every function must tolerate (spec/function.md).

import { capability_reason, referent_key } from "./referent.mjs";

export const MAX_CHARS = 20000;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

export function fromOwnContentScript(sender, extensionId) {
  if (!sender || sender.id !== extensionId) return false;
  if (!sender.tab || sender.frameId !== 0) return false;
  return typeof sender.url === "string" && /^https?:\/\//i.test(sender.url);
}

export function buildCapture(message, sender, { newId, now }) {
  const raw = typeof message.text === "string" ? message.text.trim() : "";
  if (!raw) throw new TypeError("capture: no selected text");
  const clipped = raw.length > MAX_CHARS || message.text_truncated === true;
  const at = typeof message.at === "string" && ISO.test(message.at) ? message.at : now();
  const url = sender.url;
  return {
    event: "capture",
    capture_id: newId(),
    at,
    method: "selection",
    url_count: 1,
    url,
    referent_key: referent_key(url),
    capability: capability_reason(url),
    text: raw.slice(0, MAX_CHARS),
    text_truncated: clipped,
  };
}

export function makeCaptureHandler({ journal, extensionId, newId, now }) {
  const ids = newId || (() => crypto.randomUUID());
  const clock = now || (() => new Date().toISOString());
  return function handle(message, sender) {
    if (!message || message.type !== "capture/selection") return undefined;
    if (!fromOwnContentScript(sender, extensionId)) return undefined;
    let event;
    try {
      event = buildCapture(message, sender, { newId: ids, now: clock });
    } catch (err) {
      return Promise.resolve({ ok: false, error: err.message });
    }
    return journal.append(event).then(
      (seq) => ({ ok: true, seq }),
      (err) => ({ ok: false, error: String(err && err.message ? err.message : err) }),
    );
  };
}
