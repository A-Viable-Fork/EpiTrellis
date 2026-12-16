// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// The host half of the Worker runner (worker-runner.js beside this file): starts one Worker per run,
// posts the run, grants a fetch only for an exact destination the function's header declares under
// egress, and returns what the function printed. It holds no environment of its own: the caller passes
// spawn (how to start a Worker on worker-runner.js) and realFetch (the host's own fetch), so the Firefox
// background and the conformance suite's Node adapter share this file.
//
//   runInWorker({ source, stdin, args, egress, spawn, realFetch, timeoutMs })
//     -> Promise<{ ok: true, stdout } | { ok: false, error }>
//   spawn(onMessage) -> { post(message, transfer), terminate() }
//
// A message from the Worker can come from the function as well as from the runner, so every fetch is
// checked against the exact list here again, and only the first done message counts.

export async function runInWorker(opts) {
  const { source, stdin = "", args = [], egress = [], spawn, realFetch, timeoutMs = 60000 } = opts;
  const allowed = egress.map(String);
  return await new Promise((resolve) => {
    let settled = false;
    let worker = null;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { worker && worker.terminate(); } catch (e) { void e; }
      resolve(result);
    };
    const timer = setTimeout(() => finish({ ok: false, error: `worker-host: no answer within ${timeoutMs} ms` }), timeoutMs);
    const onMessage = async (m) => {
      if (!m || typeof m !== "object") return;
      if (m.kind === "done") {
        finish(m.ok === true ? { ok: true, stdout: typeof m.stdout === "string" ? m.stdout : "" } : { ok: false, error: String(m.error) });
        return;
      }
      if (m.kind === "fetch") {
        const reply = await hostFetch(m, allowed, realFetch);
        if (!settled) { try { worker.post(reply, reply.body ? [reply.body] : []); } catch (e) { void e; } }
      }
    };
    try {
      worker = spawn(onMessage);
      worker.post({ kind: "run", source: String(source), stdin: String(stdin), args: args.map(String), egress: allowed });
    } catch (err) {
      finish({ ok: false, error: `worker-host: ${err && err.message ? err.message : err}` });
    }
  });
}

async function hostFetch(m, allowed, realFetch) {
  const id = m.id;
  if (typeof m.url !== "string" || !allowed.includes(m.url)) {
    return { kind: "fetch-reply", id, ok: false, error: `worker-host: destination not declared: ${m.url}` };
  }
  if (typeof realFetch !== "function") {
    return { kind: "fetch-reply", id, ok: false, error: "worker-host: this host grants no fetch" };
  }
  try {
    const init = {};
    for (const k of ["method", "headers", "body"]) if (m.init && m.init[k] !== undefined) init[k] = m.init[k];
    init.redirect = "error"; // a redirect would reach an address the header did not declare
    
    const res = await realFetch(m.url, init);
    const headers = [];
    res.headers.forEach((v, k) => headers.push([k, v]));
    const body = await res.arrayBuffer();
    return { kind: "fetch-reply", id, ok: true, status: res.status, statusText: res.statusText, headers, body };
  } catch (err) {
    return { kind: "fetch-reply", id, ok: false, error: `worker-host: ${err && err.message ? err.message : err}` };
  }
}
