// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// The extension side of the Worker runner in Firefox. The owner ruled on 2026-12-16 that the runner
// lives in a sandboxed extension page with no extension API access, and that the rest of the extension
// keeps the strict default policy (docs/design/firefox-host-proposals-v0.1.md, Rulings). So an extension
// page embeds the sandboxed page (runner.html) in a frame and talks to it by postMessage only; the
// sandboxed page starts one Worker per run on background/worker-runner.js and relays its messages. Every
// rule about what a run may reach stays here, on the side that holds the real fetch: runInWorker
// (background/worker-host.mjs) posts the run, grants a fetch only for an exact destination the function
// declares under egress, takes only the first answer, and stops a run that does not answer in time.
//
//   connectSandbox({ frame, win, timeoutMs }) -> Promise<{ run(opts), close() }>
//     frame   the iframe element showing runner.html (only frame.contentWindow is used)
//     win     the extension page's window, where the sandboxed page's messages arrive
//     run({ source, stdin, args, egress, realFetch, timeoutMs }) -> runInWorker's answer
//   embedSandbox(document, timeoutMs) -> the same, after adding a hidden frame on runner.html
//
// Messages, each tagged with CHANNEL:
//   sandboxed page -> here   { channel, ready: true } once, or { channel, refused: reason } and nothing more
//   here -> sandboxed page   { channel, run, message } a runner message for run number `run`
//                            { channel, run, terminate: true } end that run's Worker
//   sandboxed page -> here   { channel, run, message } a message from that run's Worker
//
// A sandboxed page has an opaque origin, so its messages arrive with origin "null", which any other
// opaque-origin window could also send; a message counts only if its source is this frame's window, as
// MDN's page on the sandbox key says to check. For the same reason the only target origin that reaches
// the frame is "*".

import { runInWorker } from "../background/worker-host.mjs";

export const CHANNEL = "epitrellis-runner/1";

export function connectSandbox({ frame, win, timeoutMs = 10000 }) {
  return new Promise((resolve, reject) => {
    const handlers = new Map();
    let nextRun = 1;
    let state = "waiting";
    const fromFrame = (event) => event && event.source === frame.contentWindow && event.data && typeof event.data === "object" && event.data.channel === CHANNEL;
    const timer = setTimeout(() => {
      if (state !== "waiting") return;
      state = "closed";
      win.removeEventListener("message", onMessage);
      reject(new Error(`sandbox-runner: the sandboxed runner page did not answer within ${timeoutMs} ms`));
    }, timeoutMs);
    const send = (data, transfer) => frame.contentWindow.postMessage(data, "*", transfer || []);
    const close = () => {
      if (state === "closed") return;
      state = "closed";
      clearTimeout(timer);
      win.removeEventListener("message", onMessage);
      for (const run of handlers.keys()) send({ channel: CHANNEL, run, terminate: true });
      handlers.clear();
    };
    function onMessage(event) {
      if (!fromFrame(event)) return;
      const data = event.data;
      if (state === "waiting") {
        if (data.ready === true) {
          state = "ready";
          clearTimeout(timer);
          resolve({ run, close });
        } else if (typeof data.refused === "string") {
          state = "closed";
          clearTimeout(timer);
          win.removeEventListener("message", onMessage);
          reject(new Error(`sandbox-runner: the runner page refused: ${data.refused}`));
        }
        return;
      }
      if (state !== "ready") return;
      const handler = handlers.get(data.run);
      if (handler && data.message && typeof data.message === "object") handler(data.message);
    }
    win.addEventListener("message", onMessage);

    function spawn(onMessage) {
      if (state !== "ready") throw new Error("sandbox-runner: the runner page is closed");
      const run = nextRun++;
      handlers.set(run, onMessage);
      return {
        post: (message, transfer) => send({ channel: CHANNEL, run, message }, transfer),
        terminate: () => {
          if (!handlers.delete(run)) return;
          send({ channel: CHANNEL, run, terminate: true });
        },
      };
    }
    function run({ source, stdin = "", args = [], egress = [], realFetch, timeoutMs: runMs = 60000 } = {}) {
      return runInWorker({ source, stdin, args, egress, spawn, realFetch, timeoutMs: runMs });
    }
  });
}

export async function embedSandbox(document, timeoutMs = 10000) {
  const frame = document.createElement("iframe");
  frame.src = "runner.html";
  frame.hidden = true;
  frame.title = "Function runner";
  // listen before the frame loads, so its ready message is not missed
  const connecting = connectSandbox({ frame, win: document.defaultView, timeoutMs });
  document.body.append(frame);
  try {
    const sandbox = await connecting;
    return { ...sandbox, close: () => { sandbox.close(); frame.remove(); } };
  } catch (err) {
    frame.remove();
    throw err;
  }
}
