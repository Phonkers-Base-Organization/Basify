import { getStatus } from "../constants/statuses.js";
import { getCountryName, getLocale, t } from "../locales/index.js";
import { Settings } from "../services/settings.js";
import { createElement, defineStyles } from "./styles.js";
import { Tooltip } from "./Tooltip.js";

export const NAME_CLASS = "basify-artist-name";
export const EXTRAS_CLASS = "basify-artist-extras";
export const STATUS_COLOR = "--basify-status-color";

export function describeArtist(artist) {
  const status = t(getStatus(artist.getDominantLabel()).textKey);
  const summary = `${artist.name || t("unknownArtist")}: ${status}`;
  return [summary, artist.getDescription(getLocale())].filter(Boolean).join("\n");
}

const injectStyles = defineStyles(
  "artist-name",
  `
  .${NAME_CLASS}, .${NAME_CLASS} * { color: var(${STATUS_COLOR}) !important; }
  .${EXTRAS_CLASS} { display: inline-flex; align-items: center; gap: 4px; margin-left: 4px; vertical-align: middle; }
  .${EXTRAS_CLASS} img { flex: 0 0 auto; }
  .basify-status-shape { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; width: 10px; height: 10px; color: var(${STATUS_COLOR}); vertical-align: middle; }
  .basify-status-shape[data-shape="square"] { border-radius: 2px; background: currentColor; }
  .basify-status-shape[data-shape="circle"] { border-radius: 50%; background: currentColor; }
  .basify-status-shape[data-shape="triangle"] { background: currentColor; clip-path: polygon(50% 0, 100% 100%, 0 100%); }
  .basify-status-shape[data-shape="icon"] { width: 14px; height: 14px; }
  .basify-status-shape svg { width: 14px; height: 14px; }
`,
);

// Colours artist names and adds shapes and flags. Used in the playing bar, the sidebar and track rows.
export class ArtistNameRenderer {
  static decorate(link, artist, { withFlags = false } = {}) {
    injectStyles();
    const settings = Settings.get();
    const label = artist.getDominantLabel();
    ArtistNameRenderer.reset(link);
    link.dataset.basifyArtist = artist.id;

    if (settings.formatNowPlayingArtistName) {
      link.classList.add(NAME_CLASS);
      link.style.setProperty(STATUS_COLOR, getStatus(label).color);
      link.dataset.basifyStatus = label;
    }
    const extras = createElement("span", EXTRAS_CLASS);
    if (settings.showNowPlayingArtistStatusShape) {
      extras.appendChild(ArtistNameRenderer.createShape(label, () => describeArtist(artist)));
    }
    if (withFlags && settings.showNowPlayingArtistFlags) {
      for (const country of artist.countries) {
        const flag = country.createFlag(settings.emojiFlags, 16, 12);
        Tooltip.attach(flag, () => getCountryName(country.countryCode));
        extras.appendChild(flag);
      }
    }
    if (extras.childElementCount) link.after(extras);
  }

  static reset(link) {
    link.classList.remove(NAME_CLASS);
    link.style.removeProperty(STATUS_COLOR);
    delete link.dataset.basifyStatus;
    delete link.dataset.basifyArtist;
    while (link.nextElementSibling?.classList.contains(EXTRAS_CLASS)) link.nextElementSibling.remove();
  }

  static createShape(label, getTooltip) {
    injectStyles();
    const { shape, color, icon, textKey } = getStatus(label);
    const element = createElement("span", "basify-status-shape");
    element.dataset.shape = shape;
    element.style.setProperty(STATUS_COLOR, color);
    if (shape === "icon") element.innerHTML = icon;
    element.setAttribute("role", "img");
    element.setAttribute("aria-label", t(textKey));
    Tooltip.attach(element, getTooltip);
    return element;
  }
}
