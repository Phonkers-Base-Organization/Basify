import { runAfter } from "../utils/async.js";
import { Emitter } from "../utils/emitter.js";

const HIDDEN_WINDOW_DELAY_MS = 250;

// One observer for the whole page. Spotify recreates panels, bars and rows at any time, so every handler simply
// checks what is on screen and adds what is missing. Handlers must do nothing when everything is already in place.
export class DomWatcher {
  static changed = new Emitter();
  static isScheduled = false;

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
    DomWatcher.changed.on(handler);
    DomWatcher.schedule();
  }

  static schedule() {
    if (DomWatcher.isScheduled) return;
    DomWatcher.isScheduled = true;
    // Animation frames stop while the window is hidden, so a timer makes sure the work still happens.
    requestAnimationFrame(DomWatcher.run);
    runAfter(HIDDEN_WINDOW_DELAY_MS, DomWatcher.run);
  }

  static run() {
    if (!DomWatcher.isScheduled) return;
    DomWatcher.isScheduled = false;
    DomWatcher.changed.emit();
  }
}
