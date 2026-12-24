// SPDX-License-Identifier: AGPL-3.0-only
// License: AGPL-3.0 (hosts/LICENSE)
//
// The Firefox host's background script. It opens the index page as a tab from the toolbar button (on
// Android the button is a menu item, and pages open as tabs there too), and answers the extension's own
// pages for the journal. It runs no function itself: functions run in the Worker runner, which an
// extension page starts inside the sandboxed runner page (pages/sandbox-runner.mjs and pages/runner.html).
//
// Listeners are added at the top level, as an event page needs, so Firefox can wake this script for them.

import { createJournal } from "./journal.mjs";
import { makeHandler } from "./messages.mjs";

const journal = createJournal(browser.storage.local);
const handle = makeHandler({
  journal,
  extensionId: browser.runtime.id,
  extensionOrigin: browser.runtime.getURL(""),
});

browser.action.onClicked.addListener(() => {
  browser.tabs.create({ url: browser.runtime.getURL("pages/index.html") });
});

browser.runtime.onMessage.addListener((message, sender) => handle(message, sender));
