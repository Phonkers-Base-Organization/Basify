import { BasifyI18n } from "../locales/index.js";
import { Settings } from "../services/settings.js";
import { getCoverColor } from "../spotify/coverColor.js";
import { openPage } from "../spotify/navigation.js";
import { getInnerRadius } from "./corners.js";
import { createTrustBadge } from "./TrustBadge.js";
import { createElement, injectStyles } from "./styles.js";

const CARD_RADIUS = 12;
const CARD_PADDING = 16;
const LIST_PADDING = 12;
const SCROLLBAR_WIDTH = 6;
const LIST_CARD_RADIUS = getInnerRadius(CARD_RADIUS, LIST_PADDING);
const LIST_CARD_PADDING = 10;
const CONTAINER_BOTTOM = 112;
const SCREEN_MARGIN = 72;
const AFTER_HOVER_MS = 1500;
const AFTER_HOVER_STEP_MS = 250;
const REMOVE_MS = 200;
// One popup above the limit stays. It fades from its bottom edge upwards and is gone at this share of its height.
const FADED_SHARE = 0.35;
const MAX_BRIGHTNESS = 105;
const NEUTRAL_COLOR = "rgb(47, 47, 47)";

// Light covers are darkened, so white text stays readable on them.
function limitBrightness(color) {
  const channels = color.match(/\d+/g).map(Number);
  const brightness = (channels[0] * 0.299 + channels[1] * 0.587 + channels[2] * 0.114) / MAX_BRIGHTNESS;
  return brightness > 1 ? `rgb(${channels.map((value) => Math.round(value / brightness)).join(", ")})` : color;
}

function createReasonRow(reason) {
  const row = createElement("div", "basify-popup-reason");
  const { artist } = reason;
  const name = createElement(
    artist ? "button" : "div",
    "basify-popup-name",
    artist ? artist.name || BasifyI18n.t("unknownArtist") : reason.name,
  );
  if (artist) {
    name.type = "button";
    name.addEventListener("click", () => openPage(`/artist/${artist.id}`));
  }
  row.append(name, createTrustBadge(reason.label, artist));
  return row;
}

function createTrackName(track) {
  const name = createElement("button", "basify-popup-track", track.name || BasifyI18n.t("unknownTrack"));
  name.type = "button";
  name.addEventListener("click", () => openPage(`/track/${track.id}`));
  return name;
}

// Every popup rebuilds its content with `draw`, so changing the language also updates popups that are open.
class Popup {
  constructor({ color, draw, isPersistent = false, isList = false }) {
    this.element = createElement("div", `basify-popup${isList ? " is-list" : ""}`);
    this.element.setAttribute("role", "status");
    this.draw = draw;
    this.isPersistent = isPersistent;
    this.isClosed = false;
    this.timer = null;
    this.remainingMs = 0;
    this.startedAt = 0;
    this.setColor(color);
    this.redraw();
  }

  setColor(color) {
    this.element.style.setProperty("--basify-cover-color", color ? limitBrightness(color) : NEUTRAL_COLOR);
  }

  redraw() {
    const { title, content } = this.draw();
    const header = createElement("div", "basify-popup-header");
    const close = createElement("button", "basify-popup-close", "×");
    close.type = "button";
    close.setAttribute("aria-label", BasifyI18n.t("close"));
    close.addEventListener("click", () => Popups.remove(this));
    header.append(createElement("div", "basify-popup-title", title), close);
    this.element.replaceChildren(header, ...content);
  }

  // A faded popup can't be used, so clicks go to whatever is behind it.
  setFaded(isFaded) {
    this.element.classList.toggle("is-faded", isFaded);
    this.element.inert = isFaded;
  }

  restartTimer(durationMs = Settings.get().popupDurationMs) {
    this.remainingMs = durationMs;
    this.resume();
  }

  resume() {
    clearTimeout(this.timer);
    if (this.isPersistent || Popups.isHovered) return;
    this.startedAt = Date.now();
    this.timer = setTimeout(() => Popups.remove(this), this.remainingMs);
  }

  pause() {
    clearTimeout(this.timer);
    this.remainingMs = Math.max(0, this.remainingMs - (Date.now() - this.startedAt));
  }
}

export class Popups {
  static container = null;
  static popups = [];
  static isHovered = false;
  // Skips in a row, until an allowed track plays. `items` are the tracks that are visible or were pushed out by newer
  // ones. Tracks whose popup has closed were seen and don't return.
  static run = { items: [], list: null };
  static queue = Promise.resolve();

  static start() {
    Settings.changed.on(Popups.applySettings);
  }

  // Popups wait for their cover colour and keep their order. Skipping never waits for them.
  static enqueue(imageUrl, show) {
    const color = getCoverColor(imageUrl);
    Popups.queue = Popups.queue.then(async () => show(await color)).catch(console.error);
  }

  static showSkip(verdict) {
    if (!Settings.get().popupEnabled) return;
    Popups.enqueue(verdict.track.imageUrl, (color) => Popups.addSkip({ verdict, color }));
  }

  // The next skip starts a new group. Popups that are already visible stay as they are.
  static endRun() {
    Popups.queue = Popups.queue.then(() => {
      Popups.run = { items: [], list: null };
    });
  }

  static showBlockedTrack(verdict) {
    if (!Settings.get().popupEnabled) return;
    Popups.enqueue(verdict.track.imageUrl, (color) => {
      Popups.popups.filter(({ kind }) => kind === "blockedTrack").forEach((popup) => Popups.remove(popup));
      Popups.add(Popups.createTrackPopup({ verdict, color }, "trackBlocked")).kind = "blockedTrack";
    });
  }

  static showNothingToPlay(reasons = []) {
    if (!Settings.get().popupEnabled) return;
    Popups.queue = Popups.queue.then(() => {
      Popups.popups.filter(({ kind }) => kind === "nothingToPlay").forEach((popup) => Popups.remove(popup));
      const draw = () => ({
        title: BasifyI18n.t("nothingToPlay"),
        content: [
          createElement("div", "basify-popup-text", BasifyI18n.t("nothingToPlayDescription")),
          ...reasons.map(createReasonRow),
        ],
      });
      Popups.add(new Popup({ color: "rgb(114, 52, 51)", draw })).kind = "nothingToPlay";
    });
  }

  static showUpdateNotice(onOpenSettings) {
    const popup = new Popup({
      color: "rgb(38, 75, 97)",
      isPersistent: true,
      draw: () => {
        const button = createElement("button", "basify-popup-button", BasifyI18n.t("openSettings"));
        button.type = "button";
        button.addEventListener("click", () => {
          Popups.remove(popup);
          onOpenSettings();
        });
        return {
          title: BasifyI18n.t("updated"),
          content: [createElement("div", "basify-popup-text", BasifyI18n.t("updatedDescription")), button],
        };
      },
    });
    popup.onClose = () => Settings.dismissUpdateNotice();
    Popups.add(popup);
  }

  static addSkip(item) {
    const { popupMode, visibleToastLimit } = Settings.get();
    const { run } = Popups;
    if (run.list?.isClosed) Object.assign(run, { items: [], list: null });
    run.items = run.items.filter(({ popup }) => !popup?.isClosed);
    run.items.push(item);

    if (run.list) {
      Popups.updateList(run);
      return;
    }
    const isTooMany = popupMode === "optimised" && run.items.length > visibleToastLimit;
    if (popupMode === "combined" || isTooMany) {
      Popups.mergeRun();
      return;
    }
    item.popup = Popups.createTrackPopup(item, "trackSkipped");
    Popups.add(item.popup);
    // A small window can be full before the limit is reached. Nothing from this run gets lost then.
    const isIncomplete = run.items.some(({ popup }) => !Popups.popups.includes(popup));
    if (popupMode === "optimised" && isIncomplete) Popups.mergeRun();
  }

  static createTrackPopup({ verdict, color }, titleKey) {
    const reasons = verdict.getSkipReasons();
    const draw = () => ({
      title: BasifyI18n.t(titleKey),
      content: [createTrackName(verdict.track), ...reasons.map(createReasonRow)],
    });
    return new Popup({ color, draw });
  }

  // Replaces the popups of this run with one scrollable popup that lists all its tracks.
  static mergeRun() {
    const { run } = Popups;
    for (const item of run.items) {
      if (item.popup) Popups.remove(item.popup, false);
      item.popup = null;
    }
    const list = createElement("div", "basify-popup-list");
    const draw = () => {
      list.replaceChildren(...run.items.map(Popups.createListItem));
      return { title: BasifyI18n.t("tracksSkipped", { count: run.items.length }), content: [list] };
    };
    run.list = new Popup({ isList: true, draw });
    Popups.add(run.list);
    list.scrollTop = list.scrollHeight;
  }

  static updateList(run) {
    const popup = run.list;
    const list = popup.element.querySelector(".basify-popup-list");
    list.appendChild(Popups.createListItem(run.items.at(-1)));
    popup.element.querySelector(".basify-popup-title").textContent = BasifyI18n.t("tracksSkipped", {
      count: run.items.length,
    });
    // The list doesn't move while someone is reading it.
    if (!Popups.isHovered) list.scrollTop = list.scrollHeight;
    popup.restartTimer();
  }

  static createListItem({ verdict, color }) {
    const item = createElement("div", "basify-popup-card");
    item.style.setProperty("--basify-cover-color", color ? limitBrightness(color) : NEUTRAL_COLOR);
    item.append(createTrackName(verdict.track), ...verdict.getSkipReasons().map(createReasonRow));
    return item;
  }

  static add(popup) {
    Popups.injectStyles();
    if (!Popups.container?.isConnected) Popups.createContainer();
    Popups.popups.push(popup);
    Popups.container.appendChild(popup.element);
    popup.restartTimer();
    Popups.applyLimit();
    // Reading the size makes the browser draw the starting position first, so the popup can slide in.
    popup.element.getBoundingClientRect();
    popup.element.classList.add("is-visible");
    return popup;
  }

  static createContainer() {
    const container = createElement("div", "basify-popups");
    // Hovering any popup keeps all of them open.
    container.addEventListener("pointerover", () => Popups.setHovered(true));
    container.addEventListener("pointerleave", () => Popups.setHovered(false));
    container.addEventListener("focusin", () => Popups.setHovered(true));
    container.addEventListener("focusout", () => Popups.setHovered(container.matches(":hover")));
    document.body.appendChild(container);
    Popups.container = container;
    Popups.isHovered = false;
  }

  static setHovered(isHovered) {
    if (Popups.isHovered === isHovered) return;
    Popups.isHovered = isHovered;
    Popups.popups.forEach((popup, index) => {
      if (isHovered) {
        popup.pause();
        return;
      }
      popup.remainingMs = Math.max(popup.remainingMs, AFTER_HOVER_MS + index * AFTER_HOVER_STEP_MS);
      popup.resume();
    });
  }

  // The oldest popup is on top. It fades when there is one more than the limit, or when it doesn't fit on the screen,
  // and it's removed when even its visible part has no space.
  static applyLimit() {
    const limit = Settings.get().visibleToastLimit;
    const space = innerHeight - CONTAINER_BOTTOM - SCREEN_MARGIN;
    const limited = Popups.popups.filter((popup) => !popup.isPersistent);
    while (limited.length > limit + 1) Popups.remove(limited.shift(), false);
    let isFaded = false;
    while (limited.length > 1) {
      const height = Popups.container.scrollHeight;
      isFaded = limited.length > limit || height > space;
      const hidden = isFaded ? limited[0].element.offsetHeight * (1 - FADED_SHARE) : 0;
      if (height - hidden <= space) break;
      Popups.remove(limited.shift(), false);
      isFaded = false;
    }
    limited.forEach((popup, index) => popup.setFaded(isFaded && index === 0));
  }

  // Without the animation it makes room for other popups, so it doesn't count as closed.
  static remove(popup, isAnimated = true) {
    if (!Popups.popups.includes(popup)) return;
    clearTimeout(popup.timer);
    popup.isClosed = isAnimated;
    Popups.popups = Popups.popups.filter((other) => other !== popup);
    popup.onClose?.();
    const removeElement = () => {
      popup.element.remove();
      // A closed popup sends no "pointerleave", so the others would stay forever.
      if (Popups.isHovered && !Popups.container.matches(":hover")) Popups.setHovered(false);
    };
    if (!isAnimated) {
      // Done right away, because the space left on screen is measured after this.
      removeElement();
      return;
    }
    popup.element.classList.remove("is-visible");
    setTimeout(() => {
      removeElement();
      Popups.applyLimit();
    }, REMOVE_MS);
  }

  static applySettings(settings, changedKeys) {
    if (changedKeys.has("popupEnabled") && !settings.popupEnabled) {
      Popups.popups.filter((popup) => !popup.isPersistent).forEach((popup) => Popups.remove(popup));
    }
    if (changedKeys.has("locale")) Popups.popups.forEach((popup) => popup.redraw());
    if (changedKeys.has("popupDurationMs")) Popups.popups.forEach((popup) => popup.restartTimer());
    if (Popups.popups.length) Popups.applyLimit();
  }

  // The layer is just below the one of Spicetify's windows (100), so popups never cover the settings.
  static injectStyles() {
    injectStyles(
      "basify-popups-style",
      `
      .basify-popups { position: fixed; right: 24px; bottom: ${CONTAINER_BOTTOM}px; z-index: 99; display: flex; flex-direction: column; align-items: flex-end; gap: 12px; max-width: min(440px, calc(100vw - 48px)); pointer-events: none; }
      @property --basify-fade-solid { syntax: "<percentage>"; inherits: false; initial-value: 100%; }
      @property --basify-fade-end { syntax: "<percentage>"; inherits: false; initial-value: 100%; }
      .basify-popup, .basify-popup-card { display: flex; flex-direction: column; border: 1px solid rgba(255, 255, 255, 0.12); background: linear-gradient(180deg, color-mix(in srgb, var(--basify-cover-color) 80%, #101010) 0%, color-mix(in srgb, var(--basify-cover-color) 35%, #101010) 40%, #101010 100%) padding-box; color: #ffffff; }
      .basify-popup { gap: 10px; box-sizing: border-box; width: 360px; max-width: 100%; padding: ${CARD_PADDING}px; border-radius: ${CARD_RADIUS}px; box-shadow: 0 12px 40px rgba(0, 0, 0, 0.45); opacity: 0; transform: translateY(12px) scale(0.98); transition: opacity 0.2s ease, transform 0.2s ease, --basify-fade-solid 0.2s ease, --basify-fade-end 0.2s ease; pointer-events: auto; }
      .basify-popup.is-visible { opacity: 1; transform: none; }
      .basify-popup.is-faded { --basify-fade-solid: 0%; --basify-fade-end: ${FADED_SHARE * 100}%; -webkit-mask-image: linear-gradient(to top, #000000 var(--basify-fade-solid), transparent var(--basify-fade-end)); mask-image: linear-gradient(to top, #000000 var(--basify-fade-solid), transparent var(--basify-fade-end)); pointer-events: none; }
      .basify-popup.is-list { padding: ${LIST_PADDING}px; background: linear-gradient(180deg, #2a2a2a, #121212) padding-box; }
      .basify-popup.is-list > .basify-popup-header { padding: 2px 4px 0; }
      .basify-popup-header { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
      .basify-popup-title { color: #e3e8eb; font-size: 14px; font-weight: 600; text-shadow: 0 1px 3px rgba(0, 0, 0, 0.45); }
      .basify-popup-close { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; margin: -4px; border: 0; border-radius: 8px; background: transparent; color: #e3e8eb; font-size: 20px; line-height: 1; cursor: pointer; }
      .basify-popup-close:hover { background: rgba(255, 255, 255, 0.14); }
      .basify-popup-track, .basify-popup-name { min-width: 0; padding: 0; border: 0; background: none; color: #ffffff; font: inherit; text-align: left; overflow: hidden; text-overflow: ellipsis; }
      .basify-popup-track { font-size: 17px; font-weight: 700; line-height: 1.3; }
      .basify-popup-name { flex: 1; font-size: 14px; font-weight: 600; white-space: nowrap; }
      button:is(.basify-popup-track, .basify-popup-name) { cursor: pointer; }
      button:is(.basify-popup-track, .basify-popup-name):hover { text-decoration: underline; }
      .basify-popup-text { font-size: 14px; font-weight: 500; line-height: 1.45; }
      .basify-popup-reason { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 8px 8px 10px; border-radius: ${getInnerRadius(CARD_RADIUS, CARD_PADDING)}px; background: rgba(255, 255, 255, 0.07); }
      .basify-popup-button { padding: 10px 16px; border: 0; border-radius: ${getInnerRadius(CARD_RADIUS, CARD_PADDING)}px; background: #ffffff; color: #101010; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; }
      .basify-popup-button:hover { background: #e3e8eb; }
      .basify-popup :is(button):focus-visible { outline: 2px solid #ffffff; outline-offset: 2px; }
      .basify-popup-list { display: flex; flex-direction: column; gap: 8px; max-height: min(320px, 40vh); margin-right: -${LIST_PADDING - 2}px; padding-right: ${LIST_PADDING - 2 - SCROLLBAR_WIDTH}px; overflow-y: auto; overscroll-behavior: contain; scrollbar-gutter: stable; scrollbar-width: auto; scrollbar-color: auto; }
      .basify-popup-list::-webkit-scrollbar { width: ${SCROLLBAR_WIDTH}px; }
      .basify-popup-list::-webkit-scrollbar-thumb { border-radius: 3px; background: rgba(255, 255, 255, 0.25); }
      .basify-popup-card { flex: 0 0 auto; gap: 8px; padding: ${LIST_CARD_PADDING}px; border-radius: ${LIST_CARD_RADIUS}px; }
      .basify-popup-card .basify-popup-track { font-size: 15px; }
      .basify-popup-card .basify-popup-reason { padding: 5px 6px 5px 8px; border-radius: ${getInnerRadius(LIST_CARD_RADIUS, LIST_CARD_PADDING)}px; }
      .basify-popup .basify-badge { --basify-badge-size: 12px; }
      @media (prefers-reduced-motion: reduce) { .basify-popup { transition: none; transform: none; } }
    `,
    );
  }
}
