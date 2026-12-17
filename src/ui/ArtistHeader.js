import { getGrowingHeaderCss, Selectors } from "../spotify/dom.js";
import { BasifyI18n } from "../locales/index.js";
import { Settings } from "../services/settings.js";
import { createCountryBadge, createPlainBadge, createTrustBadge } from "./TrustBadge.js";
import { createElement, injectStyles } from "./styles.js";

const SECTION_CLASS = "basify-artist-info";
const TITLE_CLASS = "basify-artist-title";

// Countries and trust badges under the artist's name, and a link to PhonkersBase on the name itself.
export class ArtistHeaderRenderer {
  static resizeObserver = null;

  // `signature` describes what should be shown, so nothing is redrawn while it stays the same.
  static render(headerText, artist, signature) {
    const current = headerText.querySelector(`:scope > .${SECTION_CLASS}`);
    if (current?.dataset.signature === signature) return;
    ArtistHeaderRenderer.injectStyles();

    const section = createElement("div", SECTION_CLASS);
    section.dataset.signature = signature;
    const countries = createElement("div", "basify-artist-countries");
    const { emojiFlags } = Settings.get();
    for (const country of artist.countries) countries.appendChild(createCountryBadge(country, emojiFlags));
    if (!artist.countries.length) countries.appendChild(createPlainBadge(BasifyI18n.t("unknownOrigin")));

    const badges = createElement("div", "basify-artist-badges");
    for (const label of artist.labels) badges.appendChild(createTrustBadge(label, artist));

    const row = createElement("div", "basify-artist-info-row");
    row.append(countries, createElement("div", "basify-artist-divider"), badges);
    section.appendChild(row);
    if (current) current.replaceWith(section);
    else headerText.appendChild(section);
    ArtistHeaderRenderer.watchWidth(section, row);
    ArtistHeaderRenderer.linkTitle(headerText.querySelector(Selectors.pageHeaderTitle), artist);
  }

  // Everything stays on one line while it fits. Otherwise both sides become columns, and the divider moves next to
  // the widest country.
  static watchWidth(section, row) {
    ArtistHeaderRenderer.resizeObserver?.disconnect();
    ArtistHeaderRenderer.resizeObserver = new ResizeObserver(() => {
      row.classList.remove("is-stacked");
      row.classList.toggle("is-stacked", row.scrollWidth > section.clientWidth);
    });
    ArtistHeaderRenderer.resizeObserver.observe(section);
  }

  static remove() {
    ArtistHeaderRenderer.resizeObserver?.disconnect();
    document.querySelectorAll(`.${SECTION_CLASS}`).forEach((element) => element.remove());
    for (const title of document.querySelectorAll(`.${TITLE_CLASS}`)) {
      title.classList.remove(TITLE_CLASS);
      title.removeAttribute("role");
      title.removeAttribute("tabindex");
      title.onclick = title.onkeydown = null;
    }
  }

  static linkTitle(title, artist) {
    if (!title) return;
    const open = () => {
      const search = new URLSearchParams({ search: artist.id });
      window.open(`https://www.phonkersbase.com/${BasifyI18n.getLocale()}?${search}`, "_blank", "noopener,noreferrer");
    };
    title.classList.add(TITLE_CLASS);
    title.setAttribute("role", "link");
    title.setAttribute("tabindex", "0");
    title.onclick = open;
    title.onkeydown = (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      open();
    };
  }

  // Sizes follow the header's own width, so they also work with a scaled interface or a narrow window.
  static injectStyles() {
    injectStyles(
      "basify-artist-header-style",
      `
      ${getGrowingHeaderCss(`.${SECTION_CLASS}`)}
      .${SECTION_CLASS} { container: basify-artist / inline-size; width: 100%; margin: 6px 0; --basify-badge-size: 14px; }
      .basify-artist-info-row { --basify-badge-size: clamp(12px, 2.4cqi, 16px); display: flex; align-items: stretch; gap: 12px; }
      .basify-artist-countries, .basify-artist-badges { display: flex; align-items: center; gap: 6px 8px; }
      .basify-artist-divider { width: 1px; min-height: 24px; background: rgba(255, 255, 255, 0.35); }
      .basify-artist-info-row:not(.is-stacked) > * { flex: 0 0 auto; flex-wrap: nowrap; }
      .is-stacked > :is(.basify-artist-countries, .basify-artist-badges) { flex-direction: column; flex-wrap: nowrap; align-items: flex-start; justify-content: center; }
      .${TITLE_CLASS} { flex-shrink: 0 !important; width: fit-content; max-width: 100%; cursor: pointer; color: transparent !important; -webkit-text-fill-color: transparent; background-image: radial-gradient(ellipse at center, var(--spice-button, #1ed760) 0%, color-mix(in srgb, var(--spice-button, #1ed760) 95%, transparent) 30%, color-mix(in srgb, var(--spice-button, #1ed760) 70%, transparent) 52%, color-mix(in srgb, var(--spice-button, #1ed760) 35%, transparent) 72%, transparent 100%), linear-gradient(var(--spice-text, #ffffff), var(--spice-text, #ffffff)); background-repeat: no-repeat; background-position: center center; background-size: 0% 0%, 100% 100%; background-clip: text; -webkit-background-clip: text; transition: background-size 0.42s cubic-bezier(0.4, 0, 1, 1); }
      .${TITLE_CLASS} * { color: inherit !important; -webkit-text-fill-color: inherit !important; cursor: pointer; }
      .${TITLE_CLASS}:is(:hover, :focus-visible) { background-size: 220% 500%, 100% 100%; transition: background-size 0.75s cubic-bezier(0.16, 1, 0.3, 1); }
      @media (prefers-reduced-motion: reduce) { .${TITLE_CLASS} { transition: none !important; } }
    `,
    );
  }
}
