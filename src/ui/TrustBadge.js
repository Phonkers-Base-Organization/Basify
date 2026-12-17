import { getStatus } from "../constants/statuses.js";
import { BasifyI18n } from "../locales/index.js";
import { getInnerRadius } from "./corners.js";
import { createElement, injectStyles } from "./styles.js";

const CARD_RADIUS = 12;
const CARD_PADDING = 24;

function createIcon(svg) {
  const icon = createElement("span", "basify-badge-icon");
  icon.setAttribute("aria-hidden", "true");
  icon.innerHTML = svg;
  return icon;
}

// A coloured tag such as "Don't listen". It opens the artist's description when there is one.
export function createTrustBadge(label, artist = null) {
  injectBadgeStyles();
  const status = getStatus(label);
  const description = label === "approved" ? null : artist?.getDescription(BasifyI18n.getLocale());
  const badge = createElement(description ? "button" : "span", "basify-badge");
  badge.style.setProperty("--basify-badge-color", status.badgeColor);
  badge.append(createElement("span", "", BasifyI18n.t(status.textKey)), createIcon(status.icon));
  if (description) {
    badge.type = "button";
    badge.classList.add("is-clickable");
    badge.addEventListener("click", (event) => {
      event.stopPropagation();
      openDescription(artist, label, description);
    });
  }
  return badge;
}

export function createCountryBadge(country, useEmojiFlags) {
  injectBadgeStyles();
  const badge = createElement("span", "basify-badge basify-country");
  badge.append(
    country.flagImg(useEmojiFlags, 0, 18, 24),
    createElement("span", "", BasifyI18n.countryName(country.countryCode)),
  );
  return badge;
}

export function createPlainBadge(text) {
  injectBadgeStyles();
  return createElement("span", "basify-badge basify-country", text);
}

function openDescription(artist, label, description) {
  const card = createElement("div", "basify-description");
  card.style.setProperty("--basify-badge-color", getStatus(label).badgeColor);
  const text = createElement("p", "", description.charAt(0).toUpperCase() + description.slice(1));
  card.append(createTrustBadge(label), text);
  Spicetify.PopupModal.display({ title: artist.name || BasifyI18n.t("unknownArtist"), content: card });
}

function injectBadgeStyles() {
  injectStyles(
    "basify-badge-style",
    `
    .basify-badge { display: inline-flex; align-items: center; gap: 6px; flex: 0 0 auto; padding: 0.4em 0.65em; border: 0; border-radius: 8px; background: color-mix(in srgb, var(--basify-badge-color, #2f2f2f) 82%, transparent); color: #ffffff; font: inherit; font-size: var(--basify-badge-size, 14px); font-weight: 500; line-height: 1.2; white-space: nowrap; }
    .basify-badge.is-clickable { cursor: pointer; transition: filter 0.15s ease; }
    .basify-badge.is-clickable:hover { filter: brightness(1.25); }
    .basify-badge.is-clickable:focus-visible { outline: 2px solid #ffffff; outline-offset: 2px; }
    .basify-badge img { width: 1.5em !important; height: 1.125em !important; border-radius: 2px; }
    .basify-badge-icon { display: inline-flex; }
    .basify-badge-icon svg { width: 1.25em; height: 1.25em; margin: 0 !important; }
    .basify-description { display: flex; flex-direction: column; align-items: flex-start; gap: 16px; padding: ${CARD_PADDING}px; border: 1px solid color-mix(in srgb, var(--basify-badge-color) 55%, transparent); border-radius: ${CARD_RADIUS}px; background: linear-gradient(180deg, color-mix(in srgb, var(--basify-badge-color) 28%, #101010) 0%, #101010 72%); --basify-badge-size: 16px; }
    .basify-description .basify-badge { border-radius: ${Math.min(8, getInnerRadius(CARD_RADIUS, CARD_PADDING))}px; }
    .basify-description p { margin: 0; color: #e3e8eb; font-size: 15px; font-weight: 500; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
  `,
  );
}
