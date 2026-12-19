import { getStatus } from "../constants/statuses.js";
import { Selectors } from "../spotify/dom.js";
import { injectStyles } from "./styles.js";

const PANEL = `${Selectors.rightSidebarPanel} > div:first-child`;
// The video is a layer of its own above the panel's background and scrolls with the content.
const VIDEO_LAYER = `${Selectors.rightSidebarPanel} div:has(> div > div > video)`;
// Transparent at the top of the page, but opaque after scrolling, so it needs a copy of the glow.
const HEADER = `${PANEL} > div:first-child:not(:only-child)`;
const HEADER_FADE_PX = 60;
const SIDES = "inset 0 0 18px 1px color-mix(in srgb, var(--basify-glow-color) 42%, transparent)";
const TOP = "inset 0 26px 34px -18px color-mix(in srgb, var(--basify-glow-color) 60%, transparent)";

// A glow in the colour of the playing track along the top and sides of the right sidebar. It only uses CSS, so it
// appears whenever Spotify creates the panel and never blocks clicks.
export class SidebarGlow {
  static isListening = false;
  static scroller = null;

  static apply(theme) {
    const root = document.documentElement;
    if (!theme) {
      delete root.dataset.basifyGlow;
      return;
    }
    SidebarGlow.injectStyles();
    SidebarGlow.followScrolling();
    SidebarGlow.updateScroll();
    if (root.dataset.basifyGlow === theme) return;
    root.dataset.basifyGlow = theme;
    root.style.setProperty("--basify-glow-color", getStatus(theme).nameColor);
  }

  // Keeps the glow on the video in place while the video scrolls away underneath it, and tells the panel's header
  // when it covers the content.
  static followScrolling() {
    if (SidebarGlow.isListening) return;
    SidebarGlow.isListening = true;
    const options = { capture: true, passive: true };
    document.addEventListener(
      "scroll",
      ({ target }) => {
        const panel = target.closest?.(Selectors.rightSidebarPanel);
        // Smaller parts of the panel, such as the lyrics, can scroll too.
        if (!panel || target.offsetHeight < panel.offsetHeight) return;
        SidebarGlow.scroller = target;
        SidebarGlow.updateScroll();
      },
      options,
    );
    // Spotify can rebuild the panel for a new track, which returns it to the top without a scroll event.
    document.addEventListener("loadeddata", SidebarGlow.updateScroll, options);
  }

  static updateScroll() {
    const scrollTop = SidebarGlow.scroller?.isConnected ? SidebarGlow.scroller.scrollTop : 0;
    const { style } = document.documentElement;
    style.setProperty("--basify-sidebar-scroll", `${scrollTop}px`);
    style.setProperty("--basify-sidebar-header", String(Math.min(1, scrollTop / HEADER_FADE_PX)));
  }

  static injectStyles() {
    injectStyles(
      "basify-sidebar-glow-style",
      `
      :root[data-basify-glow] ${PANEL}::before, :root[data-basify-glow] ${VIDEO_LAYER}::after {
        content: ""; position: absolute; inset: 0; pointer-events: none; border-radius: 8px;
        box-shadow: ${SIDES}, ${TOP};
        -webkit-mask-image: linear-gradient(#000000, transparent 80%); mask-image: linear-gradient(#000000, transparent 80%);
      }
      :root[data-basify-glow] ${HEADER}::before {
        content: ""; position: absolute; z-index: -1; inset: 0; overflow: hidden; pointer-events: none; border-radius: 8px 8px 0 0; opacity: var(--basify-sidebar-header, 0);
        box-shadow: ${SIDES}, ${TOP}; clip-path: inset(0); -webkit-mask-image: linear-gradient(#000000 60%, transparent); mask-image: linear-gradient(#000000 60%, transparent);
      }
      :root[data-basify-glow] ${VIDEO_LAYER}::after { inset: var(--basify-sidebar-scroll, 0px) 0 auto; height: min(100%, 100vh - 150px); }
      ${Selectors.rightSidebar} .basify-artist-name[data-basify-status="base"] { --basify-status-color: #b7a0ff !important; }
      ${Selectors.rightSidebar} .basify-artist-name:is([data-basify-status="noInfo"], [data-basify-status="unknown"]) { --basify-status-color: #c4c4c4 !important; }
    `,
    );
  }
}
