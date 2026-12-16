# Manual tests: selection capture

What Node cannot show about the selection button (content/selection.js with background/capture.mjs): how
it behaves in a real Firefox, with a real selection, on a real phone. Run them after the button is wired
into the extension. Use pages you are happy to have in a test journal, and clear the temporary add-on's
storage afterwards; no capture from these runs goes into the repository.

## Desktop Firefox

1. Load the package as a temporary add-on from about:debugging, This Firefox, Load Temporary Add-on.
   If Firefox asks for access to web pages, grant it for the test.
2. Open the extension's index page from the toolbar button and note the journal count.
3. On an https page, select a sentence with the mouse. A "Save to journal" button appears under the
   selection within about a quarter of a second. The index page's count has not changed.
4. Press the button. The selection stays highlighted until the note "Saved to your journal." shows, and
   the count goes up by one.
5. Select with the keyboard (Shift and the arrow keys), press Alt+Shift+J: focus moves to the button and
   a focus ring shows. Enter saves. Select again, Alt+Shift+J, then Escape: the button closes, focus goes
   back where it was, and nothing is saved.
6. On a page that uses Alt+Shift+J itself, the page's shortcut still works whenever no button is showing.
7. Select text inside an embedded frame: no button (the button runs in a tab's top frame only).
8. Select text inside a text box: Firefox keeps form-field selections out of the page selection, so the
   button may show and then save nothing. Expected; note what happens.
9. Turn on reduced motion and dark mode in the system settings: the button does not move or fade, and its
   text is readable on it.
10. In about:debugging, Inspect, Storage, the newest journal key holds a "capture" event whose "url" is
    the page's address, with "referent_key", "capability" (null on an ordinary page), the trimmed text,
    and the press time.

## Firefox for Android

1. Install the package by one of the routes in the Firefox for Android notes (EpiTrellis draft PR 19,
   not yet merged): a temporary load from a computer over USB, or install from file where the debug
   menu offers it.
2. Long-press to select a sentence. The button appears under the selection and is not hidden by the
   system's copy and share bar; drag the selection handles and the button follows.
3. Tap the button. The selection is not lost before the tap registers; the note "Saved to your journal."
   shows.
4. Open the extension's menu item: the index page opens as a tab and the count went up by one.
5. Zoom in and scroll, then select again: the button still sits under the selection.
6. With the system font size at its largest, the button's label fits and the button is at least as tall
   as a fingertip.
