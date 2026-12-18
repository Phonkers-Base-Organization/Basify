import { runAfter } from "../utils/async.js";

// One observer for the whole page. Spotify recreates panels, bars and rows at any time, so every handler simply
// checks what is on screen and adds what is missing. Handlers must do nothing when everything is already in place.
export class DomWatcher {
  static handlers = new Set();
  static scheduled = false;

  static start() {
    new MutationObserver(DomWatcher.schedule).observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["href"],
    });
    DomWatcher.schedule();
  }

  static add(handler) {
    DomWatcher.handlers.add(handler);
    DomWatcher.schedule();
  }

  static schedule() {
    if (DomWatcher.scheduled) return;
    DomWatcher.scheduled = true;
    const run = () => {
      if (!DomWatcher.scheduled) return;
      DomWatcher.scheduled = false;
      for (const handler of DomWatcher.handlers) {
        try {
          handler();
        } catch (error) {
          console.error("[Basify] Page update failed:", error);
        }
      }
    };
    // Animation frames stop while the window is hidden, so a timer makes sure the work still happens.
    requestAnimationFrame(run);
    runAfter(250, run);
  }
}
