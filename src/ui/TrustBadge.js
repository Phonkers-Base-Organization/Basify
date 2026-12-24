import { getStatus } from "../constants/statuses.js";
import { CARD_RADIUS, Colors, fade, FOCUS_RING } from "../constants/theme.js";
import { getCountryName, getLocale, t } from "../locales/index.js";
import { getInnerRadius } from "./corners.js";
import { createElement, defineStyles } from "./styles.js";

const CARD_PADDING = 24;

const injectBadgeStyles = defineStyles(
  "badge",
  `
  .basify-badge { display: inline-flex; align-items: center; gap: 6px; flex: 0 0 auto; padding: 0.4em 0.65em; border: 0; border-radius: 8px; background: ${fade(`var(--basify-badge-color, ${Colors.neutral})`, 82)}; color: ${Colors.white}; font: inherit; font-size: var(--basify-badge-size, 14px); font-weight: 500; line-height: 1.2; white-space: nowrap; }
  .basify-badge.is-clickable { cursor: pointer; transition: filter 0.15s ease; }
  .basify-badge.is-clickable:hover { filter: brightness(1.25); }
  .basify-badge.is-clickable:focus-visible { ${FOCUS_RING} }
  .basify-badge img { width: 1.5em !important; height: 1.125em !important; border-radius: 2px; }
  .basify-badge-icon { display: inline-flex; }
  .basify-badge-icon svg { width: 1.25em; height: 1.25em; }
  .basify-description { display: flex; flex-direction: column; align-items: flex-start; gap: 16px; padding: ${CARD_PADDING}px; border: 1px solid ${fade("var(--basify-badge-color)", 55)}; border-radius: ${CARD_RADIUS}px; background: linear-gradient(180deg, color-mix(in srgb, var(--basify-badge-color) 28%, ${Colors.background}) 0%, ${Colors.background} 72%); --basify-badge-size: 16px; }
  .basify-description .basify-badge { border-radius: ${Math.min(8, getInnerRadius(CARD_RADIUS, CARD_PADDING))}px; }
  .basify-description p { margin: 0; color: ${Colors.textSoft}; font-size: 15px; font-weight: 500; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
`,
);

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
  const description = label === "approved" ? null : artist?.getDescription(getLocale());
  const badge = createElement(description ? "button" : "span", "basify-badge");
  badge.style.setProperty("--basify-badge-color", status.badgeColor);
  badge.append(createElement("span", "", t(status.textKey)), createIcon(status.icon));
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
  const badge = createElement("span", "basify-badge");
  badge.append(
    country.createFlag(useEmojiFlags, 24, 18),
    createElement("span", "", getCountryName(country.countryCode)),
  );
  return badge;
}

export function createPlainBadge(text) {
  injectBadgeStyles();
  return createElement("span", "basify-badge", text);
}

function openDescription(artist, label, description) {
  const card = createElement("div", "basify-description");
  card.style.setProperty("--basify-badge-color", getStatus(label).badgeColor);
  const text = createElement("p", "", description.charAt(0).toUpperCase() + description.slice(1));
  card.append(createTrustBadge(label), text);
  Spicetify.PopupModal.display({ title: artist.name || t("unknownArtist"), content: card });
}
