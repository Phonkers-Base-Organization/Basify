import { getStatus } from "../constants/statuses.js";
import { Selectors } from "../spotify/dom.js";
import { createElement, injectStyles } from "./styles.js";

const OVERLAY_CLASS = "basify-bar-theme";

export class NowPlayingBarTheme {
  static apply(theme) {
    const bar = document.querySelector(Selectors.nowPlayingBar);
    if (!bar) return;
    let overlay = bar.querySelector(`:scope > .${OVERLAY_CLASS}`);
    if (!theme) {
      overlay?.remove();
      return;
    }
    if (overlay?.dataset.status === theme) return;
    NowPlayingBarTheme.injectStyles();
    if (!overlay) {
      overlay = createElement("div", OVERLAY_CLASS);
      overlay.setAttribute("aria-hidden", "true");
      bar.prepend(overlay);
    }
    overlay.dataset.status = theme;
    overlay.style.setProperty("--basify-theme-color", getStatus(theme).badgeColor);
  }

  static injectStyles() {
    injectStyles(
      "basify-bar-theme-style",
      `
      ${Selectors.nowPlayingBar} { position: relative; isolation: isolate; overflow: hidden; }
      .${OVERLAY_CLASS} { position: absolute; inset: 0; z-index: 0; pointer-events: none; opacity: 0.82; mix-blend-mode: screen; contain: strict; background: radial-gradient(circle at left center, color-mix(in srgb, var(--basify-theme-color) 95%, transparent) 0%, color-mix(in srgb, var(--basify-theme-color) 75%, transparent) 8%, transparent 22%), radial-gradient(circle at right center, color-mix(in srgb, var(--basify-theme-color) 95%, transparent) 0%, color-mix(in srgb, var(--basify-theme-color) 75%, transparent) 8%, transparent 22%), linear-gradient(90deg, color-mix(in srgb, var(--basify-theme-color) 45%, transparent) 0%, transparent 28%, transparent 72%, color-mix(in srgb, var(--basify-theme-color) 45%, transparent) 100%); }
      ${Selectors.nowPlayingBar} > :not(.${OVERLAY_CLASS}) { position: relative; z-index: 1; }
      .${OVERLAY_CLASS}:is([data-status="approved"], [data-status="pride"], [data-status="base"]) { opacity: 0.68; }
      .${OVERLAY_CLASS}:is([data-status="unknown"], [data-status="noInfo"]) { opacity: 0.58; }
    `,
    );
  }
}
