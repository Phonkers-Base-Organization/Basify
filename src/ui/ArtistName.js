import { getStatus } from "../constants/statuses.js";
import { crownSvg, starSvg, unknownSvg } from "../constants/icons.js";
import { BasifyI18n } from "../locales/index.js";
import { Settings } from "../services/settings.js";
import { Tooltip } from "./Tooltip.js";
import { createElement, injectStyles } from "./styles.js";

const SHAPE_ICONS = { crown: crownSvg, star: starSvg, world: unknownSvg };

export function describeArtist(artist) {
  const locale = BasifyI18n.getLocale();
  const status = BasifyI18n.t(getStatus(artist.getDominantLabel()).textKey);
  const description = artist.getDescription(locale);
  return `${artist.name || BasifyI18n.t("unknownArtist")}: ${status}${description ? `\n${description}` : ""}`;
}

// Colours artist names and adds shapes and flags. Used in the playing bar, the sidebar and track rows.
export class ArtistNameRenderer {
  static decorate(link, artist, { withFlags = false } = {}) {
    ArtistNameRenderer.injectStyles();
    const settings = Settings.get();
    const label = artist.getDominantLabel();
    ArtistNameRenderer.reset(link);
    link.dataset.basifyArtist = artist.id;

    if (settings.formatNowPlayingArtistName) {
      link.classList.add("basify-artist-name");
      link.style.setProperty("--basify-status-color", getStatus(label).nameColor);
      link.dataset.basifyStatus = label;
    }
    const extras = createElement("span", "basify-artist-extras");
    if (settings.showNowPlayingArtistStatusShape) {
      extras.appendChild(ArtistNameRenderer.createShape(label, () => describeArtist(artist)));
    }
    if (withFlags && settings.showNowPlayingArtistFlags) {
      for (const country of artist.countries) {
        const flag = country.flagImg(settings.emojiFlags, 0, 12, 16);
        Tooltip.attach(flag, () => BasifyI18n.countryName(country.countryCode));
        extras.appendChild(flag);
      }
    }
    if (extras.childElementCount) link.after(extras);
  }

  static reset(link) {
    link.classList.remove("basify-artist-name");
    link.style.removeProperty("--basify-status-color");
    delete link.dataset.basifyStatus;
    delete link.dataset.basifyArtist;
    while (link.nextElementSibling?.classList.contains("basify-artist-extras")) link.nextElementSibling.remove();
  }

  static createShape(label, getTooltip) {
    ArtistNameRenderer.injectStyles();
    const { shape, nameColor } = getStatus(label);
    const element = createElement("span", "basify-status-shape");
    element.dataset.shape = shape;
    element.style.setProperty("--basify-status-color", nameColor);
    if (SHAPE_ICONS[shape]) element.innerHTML = SHAPE_ICONS[shape];
    element.setAttribute("role", "img");
    element.setAttribute("aria-label", BasifyI18n.t(getStatus(label).textKey));
    if (getTooltip) Tooltip.attach(element, getTooltip);
    return element;
  }

  static injectStyles() {
    injectStyles(
      "basify-artist-name-style",
      `
      .basify-artist-name, .basify-artist-name * { color: var(--basify-status-color) !important; }
      .basify-artist-extras { display: inline-flex; align-items: center; gap: 4px; margin-left: 4px; vertical-align: middle; }
      .basify-artist-extras img { flex: 0 0 auto; }
      .basify-status-shape { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; width: 10px; height: 10px; color: var(--basify-status-color); vertical-align: middle; }
      .basify-status-shape[data-shape="square"] { border-radius: 2px; background: currentColor; }
      .basify-status-shape[data-shape="circle"] { border-radius: 50%; background: currentColor; }
      .basify-status-shape[data-shape="triangle"] { background: currentColor; clip-path: polygon(50% 0, 100% 100%, 0 100%); }
      .basify-status-shape:is([data-shape="crown"], [data-shape="star"], [data-shape="world"]) { width: 14px; height: 14px; }
      .basify-status-shape svg { width: 14px; height: 14px; margin: 0 !important; }
    `,
    );
  }
}
