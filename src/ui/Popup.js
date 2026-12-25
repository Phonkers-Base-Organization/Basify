import { CARD_RADIUS, CARD_SHADOW, Colors, fade, FOCUS_RING, REDUCED_MOTION } from "../constants/theme.js";
import { t } from "../locales/index.js";
import { openPage } from "../spotify/navigation.js";
import { getInnerRadius } from "./corners.js";
import { createButton, createElement, defineStyles } from "./styles.js";
import { createTrustBadge } from "./TrustBadge.js";

const COVER_COLOR = "--basify-cover-color";
const CARD_PADDING = 16;
const CONTENT_RADIUS = getInnerRadius(CARD_RADIUS, CARD_PADDING);
const LIST_PADDING = 12;
const LIST_CARD_PADDING = 10;
const LIST_CARD_RADIUS = getInnerRadius(CARD_RADIUS, LIST_PADDING);
const SCROLLBAR_WIDTH = 6;
// A faded popup is gone at this share of its height, counted from its bottom edge.
export const FADED_SHARE = 0.35;
const MAX_BRIGHTNESS = 105;

const createCoverLight = (percent) => `color-mix(in srgb, var(${COVER_COLOR}) ${percent}%, ${Colors.background})`;
const CARD_BACKGROUND = `linear-gradient(180deg, ${createCoverLight(80)} 0%, ${createCoverLight(35)} 40%, ${Colors.background} 100%)`;
const FADE = `linear-gradient(to top, ${Colors.black} var(--basify-fade-solid), transparent var(--basify-fade-end))`;

const injectStyles = defineStyles(
  "popup",
  `
  @property --basify-fade-solid { syntax: "<percentage>"; inherits: false; initial-value: 100%; }
  @property --basify-fade-end { syntax: "<percentage>"; inherits: false; initial-value: 100%; }
  .basify-popup, .basify-popup-card { display: flex; flex-direction: column; border: 1px solid ${fade(Colors.white, 12)}; background: ${CARD_BACKGROUND} padding-box; color: ${Colors.white}; }
  .basify-popup { gap: 10px; box-sizing: border-box; width: 360px; max-width: 100%; padding: ${CARD_PADDING}px; border-radius: ${CARD_RADIUS}px; box-shadow: ${CARD_SHADOW}; opacity: 0; transform: translateY(12px) scale(0.98); transition: opacity 0.2s ease, transform 0.2s ease, --basify-fade-solid 0.2s ease, --basify-fade-end 0.2s ease; pointer-events: auto; }
  .basify-popup.is-visible { opacity: 1; transform: none; }
  .basify-popup.is-faded { --basify-fade-solid: 0%; --basify-fade-end: ${FADED_SHARE * 100}%; -webkit-mask-image: ${FADE}; mask-image: ${FADE}; pointer-events: none; }
  .basify-popup.is-list { padding: ${LIST_PADDING}px; background: linear-gradient(180deg, ${Colors.surfaceTop}, ${Colors.surfaceBottom}) padding-box; }
  .basify-popup.is-list > .basify-popup-header { padding: 2px 4px 0; }
  .basify-popup-header { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .basify-popup-title { color: ${Colors.textSoft}; font-size: 14px; font-weight: 600; text-shadow: 0 1px 3px ${fade(Colors.black, 45)}; }
  .basify-popup-close { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; margin: -4px; border: 0; border-radius: 8px; background: transparent; color: ${Colors.textSoft}; font-size: 20px; line-height: 1; cursor: pointer; }
  .basify-popup-close:hover { background: ${fade(Colors.white, 14)}; }
  .basify-popup-track, .basify-popup-name { min-width: 0; padding: 0; border: 0; background: none; color: ${Colors.white}; font: inherit; text-align: left; overflow: hidden; text-overflow: ellipsis; }
  .basify-popup-track { font-size: 17px; font-weight: 700; line-height: 1.3; }
  .basify-popup-name { flex: 1; font-size: 14px; font-weight: 600; white-space: nowrap; }
  button:is(.basify-popup-track, .basify-popup-name) { cursor: pointer; }
  button:is(.basify-popup-track, .basify-popup-name):hover { text-decoration: underline; }
  .basify-popup-text { font-size: 14px; font-weight: 500; line-height: 1.45; }
  .basify-popup-reason { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 8px 8px 10px; border-radius: ${CONTENT_RADIUS}px; background: ${fade(Colors.white, 7)}; }
  .basify-popup-button { padding: 10px 16px; border: 0; border-radius: ${CONTENT_RADIUS}px; background: ${Colors.white}; color: ${Colors.background}; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; }
  .basify-popup-button:hover { background: ${Colors.textSoft}; }
  .basify-popup :is(button):focus-visible { ${FOCUS_RING} }
  .basify-popup-list { display: flex; flex-direction: column; gap: 8px; max-height: min(320px, 40vh); margin-right: -${LIST_PADDING - 2}px; padding-right: ${LIST_PADDING - 2 - SCROLLBAR_WIDTH}px; overflow-y: auto; overscroll-behavior: contain; scrollbar-gutter: stable; scrollbar-width: auto; scrollbar-color: auto; }
  .basify-popup-list::-webkit-scrollbar { width: ${SCROLLBAR_WIDTH}px; }
  .basify-popup-list::-webkit-scrollbar-thumb { border-radius: 3px; background: ${fade(Colors.white, 25)}; }
  .basify-popup-card { flex: 0 0 auto; gap: 8px; padding: ${LIST_CARD_PADDING}px; border-radius: ${LIST_CARD_RADIUS}px; }
  .basify-popup-card .basify-popup-track { font-size: 15px; }
  .basify-popup-card .basify-popup-reason { padding: 5px 6px 5px 8px; border-radius: ${getInnerRadius(LIST_CARD_RADIUS, LIST_CARD_PADDING)}px; }
  .basify-popup .basify-badge { --basify-badge-size: 12px; }
  ${REDUCED_MOTION} { .basify-popup { transition: none; transform: none; } }
`,
);

// Light covers are darkened, so white text stays readable on them.
export function toPopupColor(coverColor) {
  if (!coverColor) return Colors.neutral;
  const channels = coverColor.match(/\d+/g).map(Number);
  const [red, green, blue] = channels;
  const excess = (red * 0.299 + green * 0.587 + blue * 0.114) / MAX_BRIGHTNESS;
  return excess > 1 ? `rgb(${channels.map((value) => Math.round(value / excess)).join(", ")})` : coverColor;
}

export function createPopupText(text) {
  return createElement("div", "basify-popup-text", text);
}

// A blocked distributor or artist with its tag. Artists open their page.
export function createReasonRow({ artist, name, label }) {
  const row = createElement("div", "basify-popup-reason");
  const nameElement = artist
    ? createButton("basify-popup-name", artist.name || t("unknownArtist"), () => openPage(`/artist/${artist.id}`))
    : createElement("div", "basify-popup-name", name);
  row.append(nameElement, createTrustBadge(label, artist));
  return row;
}

// The name of a skipped track and why it was skipped.
export function createTrackContent(verdict) {
  const { track } = verdict;
  const open = () => openPage(`/track/${track.id}`);
  return [
    createButton("basify-popup-track", track.name || t("unknownTrack"), open),
    ...verdict.getSkipReasons().map(createReasonRow),
  ];
}

export function createTrackCard({ verdict, color }) {
  const card = createElement("div", "basify-popup-card");
  card.style.setProperty(COVER_COLOR, color);
  card.append(...createTrackContent(verdict));
  return card;
}

// Every popup rebuilds its content with `draw`, so changing the language also updates popups that are open.
export class Popup {
  timer = null;
  remainingMs = 0;
  startedAt = 0;
  isClosed = false;
  // Set by whoever shows the popup. It's called when the time is over or the popup is closed with its button.
  onFinish = null;

  constructor({ color = Colors.neutral, draw, isPersistent = false, isList = false }) {
    injectStyles();
    this.draw = draw;
    this.isPersistent = isPersistent;
    this.element = createElement("div", `basify-popup${isList ? " is-list" : ""}`);
    this.element.setAttribute("role", "status");
    this.element.style.setProperty(COVER_COLOR, color);
    this.title = createElement("div", "basify-popup-title");
    this.redraw();
  }

  redraw() {
    const { title, content } = this.draw();
    const header = createElement("div", "basify-popup-header");
    const close = createButton("basify-popup-close", "×", () => this.onFinish());
    close.setAttribute("aria-label", t("close"));
    this.title.textContent = title;
    header.append(this.title, close);
    this.element.replaceChildren(header, ...content);
  }

  // A faded popup can't be used, so clicks go to whatever is behind it.
  setFaded(isFaded) {
    this.element.classList.toggle("is-faded", isFaded);
    this.element.inert = isFaded;
  }

  resume() {
    clearTimeout(this.timer);
    if (this.isPersistent) return;
    this.startedAt = Date.now();
    this.timer = setTimeout(() => this.onFinish(), this.remainingMs);
  }

  pause() {
    clearTimeout(this.timer);
    this.remainingMs = Math.max(0, this.remainingMs - (Date.now() - this.startedAt));
  }
}
