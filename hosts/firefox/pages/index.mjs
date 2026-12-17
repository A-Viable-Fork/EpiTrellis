// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// The index page: says how many events the journal holds. It asks the background, which answers only
// the extension's own pages.

const out = document.getElementById("journal-count");

browser.runtime.sendMessage({ type: "journal/count" }).then(
  (answer) => {
    if (answer && answer.ok) {
      const n = answer.count;
      out.textContent = n === 0 ? "The journal is empty." : `The journal holds ${n} event${n === 1 ? "" : "s"}.`;
    } else {
      out.textContent = "The journal could not be read.";
    }
  },
  () => { out.textContent = "The journal could not be read."; },
);
