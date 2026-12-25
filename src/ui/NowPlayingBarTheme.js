import { Colors, PANEL_RADIUS } from "../constants/theme.js";
import { Selectors } from "../spotify/dom.js";
import { createGlowColor, EDGE_GLOW, setGlowColor } from "./glow.js";
import { createElement, defineStyles } from "./styles.js";

const OVERLAY_CLASS = "basify-bar-theme";
// How far the glow reaches from each end of the bar. It stays the same in a wide window.
const LENGTH = "180px";
const createEndLight = (side) => `radial-gradient(110px 100% at ${side} center, ${createGlowColor(35)}, transparent)`;
const MASK = `linear-gradient(90deg, ${Colors.black}, transparent ${LENGTH}, transparent calc(100% - ${LENGTH}), ${Colors.black})`;

const injectStyles = defineStyles(
  "bar-theme",
  `
  ${Selectors.nowPlayingBar} { position: relative; isolation: isolate; overflow: hidden; }
  .${OVERLAY_CLASS} {
    position: absolute; inset: 0; z-index: 0; pointer-events: none; contain: strict; border-radius: ${PANEL_RADIUS}px;
    background: ${createEndLight("left")}, ${createEndLight("right")};
    box-shadow: ${EDGE_GLOW};
    -webkit-mask-image: ${MASK}; mask-image: ${MASK};
  }
  ${Selectors.nowPlayingBar} > :not(.${OVERLAY_CLASS}) { position: relative; z-index: 1; }
`,
);

// A short glow in the colour of the playing track at both ends of the playing bar, like the one of the right sidebar.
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
    injectStyles();
    if (!overlay) {
      overlay = createElement("div", OVERLAY_CLASS);
      overlay.setAttribute("aria-hidden", "true");
      bar.prepend(overlay);
    }
    overlay.dataset.status = theme;
    setGlowColor(overlay, theme);
  }
}
