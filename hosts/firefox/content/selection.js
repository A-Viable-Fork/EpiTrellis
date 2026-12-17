// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// Selection capture: a floating button beside a text selection. Pressing it sends the selected text and
// the time to the background, which takes the page's address from the browser (not from this script),
// runs it through the address port in background/referent.mjs, and appends a capture event to the journal.
//
// Before the press this script reads only whether there is a selection and where it sits on screen, so it
// can place the button. It keeps a copy of the selected range without reading it. The text, and anything
// else from the page, is read only when the button is pressed, and nothing is sent before then.
//
// No context menu and no browser command: Firefox for Android has neither. On a desktop keyboard, Alt+Shift+J
// moves focus to the button while it shows; Enter or Space presses it and Escape closes it. The button sits
// in a closed shadow root, so the page's styles do not reach it, and it has no animation.
//
// A classic script, as content scripts are; scripts/test-capture.mjs runs it in node:vm with a small DOM.

(() => {
  const MAX_CHARS = 20000;
  const SHORTCUT = { altKey: true, shiftKey: true, code: "KeyJ" };
  const api = typeof browser !== "undefined" ? browser : null;
  if (!api || !api.runtime || typeof document === "undefined") return;

  let host = null;
  let button = null;
  let note = null;
  let range = null;
  let pending = null;
  let returnFocus = null;

  // The colours are the shared tokens from pages/style.css, copied here because a content script's
  // closed shadow root cannot link the extension's stylesheet without exposing it to every page.
  // scripts/test-capture.mjs checks that each value matches style.css in both themes.
  const CSS = `
    :host { all: initial; position: absolute; z-index: 2147483647; }
    .wrap {
      --paper: #f7f5f0; --ink: #1d1b17; --focus: #1f4fb5; --on-focus: #ffffff;
      font: 14px/1.4 system-ui, sans-serif;
    }
    button {
      font: inherit; color: var(--on-focus); background: var(--focus);
      border: 2px solid var(--paper); border-radius: 0.5rem; padding: 0.45rem 0.8rem;
      min-height: 44px; cursor: pointer; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
    }
    /* Two tones, so the ring shows on any page background: paper, then ink, then paper again. */
    button:focus-visible {
      outline: 3px solid var(--ink); outline-offset: 2px;
      box-shadow: 0 0 0 7px var(--paper);
    }
    .note { display: block; margin-top: 0.25rem; padding: 0.2rem 0.5rem; border-radius: 0.4rem;
      color: var(--ink); background: var(--paper); }
    .note:empty { display: none; }
    @media (prefers-color-scheme: dark) {
      .wrap { --paper: #16171a; --ink: #ecebe6; --focus: #9bbcff; --on-focus: #16171a; }
    }
    @media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
  `;

  function build() {
    host = document.createElement("epitrellis-capture");
    const root = host.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = CSS;
    const wrap = document.createElement("div");
    wrap.className = "wrap";
    button = document.createElement("button");
    button.type = "button";
    button.textContent = "Save to journal";
    button.setAttribute("aria-keyshortcuts", "Alt+Shift+J");
    button.title = "Save the selected text to your journal (Alt+Shift+J, then Enter)";
    note = document.createElement("span");
    note.className = "note";
    note.setAttribute("role", "status");
    note.setAttribute("aria-live", "polite");
    wrap.append(button, note);
    root.append(style, wrap);
    // Pressing the button must not clear the selection before it is read.
    button.addEventListener("pointerdown", (e) => e.preventDefault());
    button.addEventListener("mousedown", (e) => e.preventDefault());
    button.addEventListener("click", press);
    button.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); hide(true); } });
  }

  function place(rect) {
    const sx = window.scrollX || 0, sy = window.scrollY || 0;
    const width = window.innerWidth || 0;
    const left = Math.max(4, Math.min(rect.left, Math.max(4, width - 180)));
    host.style.left = `${Math.round(left + sx)}px`;
    host.style.top = `${Math.round(rect.bottom + sy + 8)}px`;
  }

  function show() {
    const sel = document.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) { hide(false); return; }
    range = sel.getRangeAt(0).cloneRange();
    if (!host) build();
    note.textContent = "";
    button.hidden = false;
    place(range.getBoundingClientRect());
    if (!host.isConnected) document.documentElement.append(host);
  }

  function hide(restore) {
    range = null;
    if (host && host.isConnected) host.remove();
    if (restore && returnFocus && typeof returnFocus.focus === "function") returnFocus.focus();
    returnFocus = null;
  }

  function press() {
    if (!range) return;
    const text = range.toString().trim();
    if (!text) { hide(true); return; }
    const clipped = text.length > MAX_CHARS;
    const message = {
      type: "capture/selection",
      text: clipped ? text.slice(0, MAX_CHARS) : text,
      text_truncated: clipped,
      at: new Date().toISOString(),
    };
    range = null;
    button.hidden = true;
    note.textContent = "Saving…";
    api.runtime.sendMessage(message).then(
      (answer) => { note.textContent = answer && answer.ok ? "Saved to your journal." : "Not saved."; },
      () => { note.textContent = "Not saved."; },
    ).finally(() => setTimeout(() => hide(true), 2500));
  }

  document.addEventListener("selectionchange", () => {
    clearTimeout(pending);
    pending = setTimeout(show, 250);
  });

  document.addEventListener("keydown", (e) => {
    if (!host || !host.isConnected || !range) return;
    if (e.altKey === SHORTCUT.altKey && e.shiftKey === SHORTCUT.shiftKey && e.code === SHORTCUT.code) {
      e.preventDefault();
      returnFocus = document.activeElement;
      button.focus();
    }
  }, true);
})();
