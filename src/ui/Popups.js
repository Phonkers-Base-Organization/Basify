import { Statuses } from "../constants/statuses.js";
import { t } from "../locales/index.js";
import { Settings } from "../services/settings.js";
import { getCoverColor } from "../spotify/coverColor.js";
import { Log } from "../utils/log.js";
import {
  createPopupText,
  createReasonRow,
  createTrackCard,
  createTrackContent,
  FADED_SHARE,
  Popup,
  toPopupColor,
} from "./Popup.js";
import { createButton, createElement, defineStyles } from "./styles.js";

const CONTAINER_BOTTOM = 112;
const SCREEN_MARGIN = 72;
const AFTER_HOVER_MS = 1500;
const AFTER_HOVER_STEP_MS = 250;
const REMOVE_MS = 200;

// The layer is just below the one of Spicetify's windows (100), so popups never cover the settings.
const injectStyles = defineStyles(
  "popups",
  `
  .basify-popups { position: fixed; right: 24px; bottom: ${CONTAINER_BOTTOM}px; z-index: 99; display: flex; flex-direction: column; align-items: flex-end; gap: 12px; max-width: min(440px, calc(100vw - 48px)); pointer-events: none; }
`,
);

// `items` are the tracks that are visible or were pushed out by newer ones, and `list` is the popup that shows them
// together. Tracks whose popup has closed were seen and don't return.
const createRun = () => ({ items: [], list: null });

export class Popups {
  static container = null;
  static popups = [];
  static isHovered = false;
  // Skips in a row, until an allowed track plays.
  static run = createRun();
  static queue = Promise.resolve();

  static start() {
    Settings.changed.on(Popups.applySettings);
  }

  // Popups wait for their cover colour and keep their order. Skipping never waits for them.
  static enqueue(show, imageUrl = null) {
    const coverColor = getCoverColor(imageUrl);
    Popups.queue = Popups.queue
      .then(async () => show(toPopupColor(await coverColor)))
      .catch((error) => Log.error("A popup could not be shown:", error));
  }

  static showSkip(verdict) {
    if (!Settings.get().popupEnabled) return;
    Popups.enqueue((color) => Popups.addSkip({ verdict, color }), verdict.track.imageUrl);
  }

  // The next skip starts a new group. Popups that are already visible stay as they are.
  static endRun() {
    Popups.enqueue(() => {
      Popups.run = createRun();
    });
  }

  static showBlockedTrack(verdict) {
    if (!Settings.get().popupEnabled) return;
    Popups.enqueue((color) => {
      Popups.replace("blockedTrack", Popups.createTrackPopup({ verdict, color }, "trackBlocked"));
    }, verdict.track.imageUrl);
  }

  static showNothingToPlay(reasons = []) {
    if (!Settings.get().popupEnabled) return;
    const draw = () => ({
      title: t("nothingToPlay"),
      content: [createPopupText(t("nothingToPlayDescription")), ...reasons.map(createReasonRow)],
    });
    Popups.enqueue(() => {
      Popups.replace("nothingToPlay", new Popup({ color: Statuses.blocked.badgeColor, draw }));
    });
  }

  static showUpdateNotice(openSettings) {
    const open = () => {
      Popups.remove(popup);
      openSettings();
    };
    const popup = new Popup({
      color: Statuses.pride.badgeColor,
      isPersistent: true,
      draw: () => ({
        title: t("updated"),
        content: [
          createPopupText(t("updatedDescription")),
          createButton("basify-popup-button", t("openSettings"), open),
        ],
      }),
    });
    popup.onClose = Settings.dismissUpdateNotice;
    Popups.add(popup);
  }

  static addSkip(item) {
    const { popupMode, visibleToastLimit } = Settings.get();
    if (Popups.run.list?.isClosed) Popups.run = createRun();
    const { run } = Popups;
    run.items = run.items.filter(({ popup }) => !popup?.isClosed);
    run.items.push(item);

    if (run.list) {
      Popups.updateList(run);
      return;
    }
    const isTooMany = popupMode === "optimised" && run.items.length > visibleToastLimit;
    if (popupMode === "combined" || isTooMany) {
      Popups.mergeRun(run);
      return;
    }
    item.popup = Popups.createTrackPopup(item, "trackSkipped");
    Popups.add(item.popup);
    // A small window can be full before the limit is reached. Nothing from this run gets lost then.
    const isIncomplete = run.items.some(({ popup }) => !Popups.popups.includes(popup));
    if (popupMode === "optimised" && isIncomplete) Popups.mergeRun(run);
  }

  static createTrackPopup({ verdict, color }, titleKey) {
    return new Popup({ color, draw: () => ({ title: t(titleKey), content: createTrackContent(verdict) }) });
  }

  // Replaces the popups of this run with one scrollable popup that lists all its tracks.
  static mergeRun(run) {
    for (const item of run.items) {
      if (item.popup) Popups.remove(item.popup, { isAnimated: false });
      item.popup = null;
    }
    const cards = createElement("div", "basify-popup-list");
    const draw = () => {
      cards.replaceChildren(...run.items.map(createTrackCard));
      return { title: t("tracksSkipped", { count: run.items.length }), content: [cards] };
    };
    run.list = new Popup({ isList: true, draw });
    run.list.cards = cards;
    Popups.add(run.list);
    cards.scrollTop = cards.scrollHeight;
  }

  static updateList({ items, list }) {
    list.cards.appendChild(createTrackCard(items.at(-1)));
    list.title.textContent = t("tracksSkipped", { count: items.length });
    // The list doesn't move while someone is reading it.
    if (!Popups.isHovered) list.cards.scrollTop = list.cards.scrollHeight;
    Popups.restartTimer(list);
  }

  static add(popup) {
    injectStyles();
    if (!Popups.container?.isConnected) Popups.createContainer();
    Popups.popups.push(popup);
    Popups.container.appendChild(popup.element);
    popup.onFinish = () => Popups.remove(popup);
    Popups.restartTimer(popup);
    Popups.applyLimit();
    // Reading the size makes the browser draw the starting position first, so the popup can slide in.
    popup.element.getBoundingClientRect();
    popup.element.classList.add("is-visible");
  }

  // There is only one popup of each kind at a time.
  static replace(kind, popup) {
    Popups.popups.filter((other) => other.kind === kind).forEach((other) => Popups.remove(other));
    popup.kind = kind;
    Popups.add(popup);
  }

  static restartTimer(popup) {
    popup.remainingMs = Settings.get().popupDurationMs;
    if (!Popups.isHovered) popup.resume();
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
    const removeOldest = () => Popups.remove(limited.shift(), { isAnimated: false });
    while (limited.length > limit + 1) removeOldest();
    let isFaded = false;
    while (limited.length > 1) {
      const height = Popups.container.scrollHeight;
      isFaded = limited.length > limit || height > space;
      const hidden = isFaded ? limited[0].element.offsetHeight * (1 - FADED_SHARE) : 0;
      if (height - hidden <= space) break;
      removeOldest();
      isFaded = false;
    }
    limited.forEach((popup, index) => popup.setFaded(isFaded && index === 0));
  }

  // Without the animation it makes room for other popups, so it doesn't count as closed.
  static remove(popup, { isAnimated = true } = {}) {
    if (!Popups.popups.includes(popup)) return;
    clearTimeout(popup.timer);
    popup.isClosed = isAnimated;
    Popups.popups = Popups.popups.filter((other) => other !== popup);
    popup.onClose?.();
    if (!isAnimated) {
      // Done right away, because the space left on screen is measured after this.
      Popups.removeElement(popup);
      return;
    }
    popup.element.classList.remove("is-visible");
    setTimeout(() => {
      Popups.removeElement(popup);
      Popups.applyLimit();
    }, REMOVE_MS);
  }

  static removeElement(popup) {
    popup.element.remove();
    // A closed popup sends no "pointerleave", so the others would stay forever.
    if (Popups.isHovered && !Popups.container.matches(":hover")) Popups.setHovered(false);
  }

  static applySettings(settings, changedKeys) {
    if (changedKeys.has("popupEnabled") && !settings.popupEnabled) {
      Popups.popups.filter((popup) => !popup.isPersistent).forEach((popup) => Popups.remove(popup));
    }
    if (changedKeys.has("locale")) Popups.popups.forEach((popup) => popup.redraw());
    if (changedKeys.has("popupDurationMs")) Popups.popups.forEach(Popups.restartTimer);
    if (Popups.popups.length) Popups.applyLimit();
  }
}
