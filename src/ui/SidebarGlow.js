import { Statuses } from "../constants/statuses.js";
import { Colors, PANEL_RADIUS } from "../constants/theme.js";
import { Selectors } from "../spotify/dom.js";
import { NAME_CLASS, STATUS_COLOR } from "./ArtistName.js";
import { createGlowColor, EDGE_GLOW, setGlowColor } from "./glow.js";
import { defineStyles } from "./styles.js";

const PANEL = `${Selectors.rightSidebarPanel} > div:first-child`;
// The video is a layer of its own above the panel's background and scrolls with the content.
const VIDEO_LAYER = `${Selectors.rightSidebarPanel} div:has(> div > div > video)`;
// Transparent at the top of the page, but opaque after scrolling, so it needs a copy of the glow.
const HEADER = `${PANEL} > div:first-child:not(:only-child)`;
const HEADER_FADE_PX = 60;
// The soft light is a shadow too, so it reaches equally far from the top and the sides.
const GLOW = `${EDGE_GLOW}, inset 0 0 90px 8px ${createGlowColor(30)}`;
// How far the header's copy continues below the header, so its bottom edge doesn't glow.
const HEADER_OVERLAP = "100px";

const createNameRules = () =>
  Object.entries(Statuses)
    .filter(([, { sidebarNameColor }]) => sidebarNameColor)
    .map(
      ([label, { sidebarNameColor }]) =>
        `${Selectors.rightSidebar} .${NAME_CLASS}[data-basify-status="${label}"] { ${STATUS_COLOR}: ${sidebarNameColor} !important; }`,
    )
    .join("\n");

const injectStyles = defineStyles(
  "sidebar-glow",
  `
  :root[data-basify-glow] ${PANEL}::before, :root[data-basify-glow] ${VIDEO_LAYER}::after {
    content: ""; position: absolute; inset: 0; pointer-events: none; border-radius: ${PANEL_RADIUS}px;
    box-shadow: ${GLOW};
    -webkit-mask-image: linear-gradient(${Colors.black}, transparent 80%); mask-image: linear-gradient(${Colors.black}, transparent 80%);
  }
  :root[data-basify-glow] ${HEADER}::before {
    content: ""; position: absolute; z-index: -1; inset: 0 0 -${HEADER_OVERLAP}; pointer-events: none; border-radius: ${PANEL_RADIUS}px ${PANEL_RADIUS}px 0 0; opacity: var(--basify-sidebar-header, 0);
    box-shadow: ${GLOW}; clip-path: inset(0 0 ${HEADER_OVERLAP});
  }
  :root[data-basify-glow] ${VIDEO_LAYER}::after { inset: var(--basify-sidebar-scroll, 0px) 0 auto; height: min(100%, 100vh - 150px); }
  ${createNameRules()}
`,
);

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
    injectStyles();
    SidebarGlow.followScrolling();
    SidebarGlow.updateScroll();
    if (root.dataset.basifyGlow === theme) return;
    root.dataset.basifyGlow = theme;
    setGlowColor(root, theme);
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
}
