import { CARD_RADIUS, Colors, fade, REDUCED_MOTION } from "../constants/theme.js";
import { getLocale, t } from "../locales/index.js";
import { getGrowingHeaderCss } from "../spotify/dom.js";
import { createGradient, getArcColor, getArcLength, RADIUS, STROKE } from "./gaugeScale.js";
import { createElement, defineStyles } from "./styles.js";
import { Tooltip } from "./Tooltip.js";

const CARD_CLASS = "basify-gauge-card";
const ZONES = [
  { from: 75, textKey: "rating.good" },
  { from: 40, textKey: "rating.mild" },
  { from: 0, textKey: "rating.bad" },
];
// Shown in the tooltip, together with the number of tracks.
const DETAILS = ["blockedArtists", "blockedDistributors", "warning", "unknown", "noInfo"];
const COUNT_DURATION_MS = 700;

const injectStyles = defineStyles(
  "gauge",
  `
  ${getGrowingHeaderCss(`.${CARD_CLASS}`)}
  .${CARD_CLASS} { display: flex; align-items: center; gap: 16px; width: fit-content; max-width: 100%; margin-top: 12px; padding: 12px 16px; border: 1px solid ${fade(Colors.white, 8)}; border-radius: ${CARD_RADIUS}px; background: ${fade(Colors.background, 55)}; box-sizing: border-box; }
  .basify-gauge-dial { position: relative; flex: 0 0 auto; width: 92px; }
  .basify-gauge-dial svg { display: block; width: 100%; }
  .basify-gauge-colors { width: 100px; height: 56px; background: ${createGradient()}; }
  .basify-gauge-percent { position: absolute; inset: auto 0 -2px; color: ${Colors.white}; font-size: 16px; font-weight: 700; line-height: 1.2; text-align: center; font-variant-numeric: tabular-nums; }
  .basify-gauge-texts { min-width: 0; }
  .basify-gauge-verdict { font-size: 16px; font-weight: 700; line-height: 1.3; }
  .basify-gauge-summary { color: ${Colors.textMuted}; font-size: 13px; font-weight: 500; line-height: 1.4; }
  .basify-gauge-summary:empty { display: none; }
  .${CARD_CLASS}.is-loading { animation: basify-gauge-loading 1.2s ease-in-out infinite alternate; }
  @keyframes basify-gauge-loading { from { opacity: 0.55; } to { opacity: 1; } }
  ${REDUCED_MOTION} { .${CARD_CLASS}.is-loading { animation: none; } }
`,
);

export class PlaylistGauge {
  static rating = null;
  static shownPercent = 0;
  static animation = null;

  static render(headerText, playlist, rating) {
    let card = headerText.querySelector(`:scope > .${CARD_CLASS}`);
    const signature = JSON.stringify([playlist.id, playlist.loading, rating, getLocale()]);
    if (card?.dataset.signature === signature) return;
    if (!card) {
      card = PlaylistGauge.createCard();
      headerText.appendChild(card);
    }
    card.dataset.signature = signature;
    PlaylistGauge.rating = rating;
    PlaylistGauge.update(card, playlist, rating);
  }

  static remove() {
    cancelAnimationFrame(PlaylistGauge.animation);
    PlaylistGauge.shownPercent = 0;
    document.querySelectorAll(`.${CARD_CLASS}`).forEach((card) => card.remove());
  }

  static createCard() {
    injectStyles();
    const card = createElement("div", CARD_CLASS);
    const arc = `d="M 10 50 A ${RADIUS} ${RADIUS} 0 0 1 90 50" fill="none" stroke-width="${STROKE}" stroke-linecap="round" pathLength="100"`;
    const dial = createElement("div", "basify-gauge-dial");
    dial.innerHTML = `
      <svg viewBox="0 0 100 56" aria-hidden="true">
        <mask id="basify-gauge-mask"><path class="basify-gauge-fill" ${arc} stroke="${Colors.white}"/></mask>
        <path ${arc} stroke="${Colors.neutral}"/>
        <g mask="url(#basify-gauge-mask)"><foreignObject width="100" height="56"><div class="basify-gauge-colors"></div></foreignObject></g>
      </svg>`;
    dial.appendChild(createElement("div", "basify-gauge-percent"));
    const texts = createElement("div", "basify-gauge-texts");
    texts.append(createElement("div", "basify-gauge-verdict"), createElement("div", "basify-gauge-summary"));
    card.append(dial, texts);
    Tooltip.attach(card, () => PlaylistGauge.describe());
    return card;
  }

  static update(card, playlist, rating) {
    const hasValue = Boolean(rating?.hasFilters && rating.percent !== null);
    card.classList.toggle("is-loading", playlist.loading && !hasValue);
    const { verdict, summary } = PlaylistGauge.getTexts(playlist, rating, hasValue);
    card.querySelector(".basify-gauge-verdict").textContent = verdict;
    card.querySelector(".basify-gauge-summary").textContent = summary;
    PlaylistGauge.animate(card, hasValue ? rating.percent : null);
  }

  static getTexts({ loading }, rating, hasValue) {
    if (rating && !rating.hasFilters) return { verdict: t("rating.noFilters"), summary: t("rating.noFiltersHint") };
    if (!hasValue) return { verdict: t(loading ? "rating.checking" : "rating.unavailable"), summary: "" };
    const { textKey } = ZONES.find(({ from }) => rating.percent >= from);
    const isPartial = loading && rating.checked < rating.total;
    return { verdict: t(textKey), summary: t(isPartial ? "rating.progress" : "rating.summary", rating) };
  }

  static animate(card, target) {
    cancelAnimationFrame(PlaylistGauge.animation);
    const fill = card.querySelector(".basify-gauge-fill");
    const text = card.querySelector(".basify-gauge-percent");
    const verdict = card.querySelector(".basify-gauge-verdict");
    const show = (value) => {
      PlaylistGauge.shownPercent = value;
      fill.style.strokeDasharray = `${getArcLength(value)} 200`;
      // A round line end would still be visible as a dot at zero.
      fill.style.visibility = value > 0 ? "visible" : "hidden";
      text.textContent = `${Math.floor(value)}%`;
      verdict.style.color = target === null ? Colors.textFaint : getArcColor(value);
    };
    if (target === null) {
      show(0);
      text.textContent = "–";
      return;
    }
    const start = PlaylistGauge.shownPercent;
    const canAnimate = !document.hidden && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (start === target || !canAnimate) {
      show(target);
      return;
    }
    const startedAt = performance.now();
    show(start);
    const step = (now) => {
      const progress = Math.min(1, Math.max(0, (now - startedAt) / COUNT_DURATION_MS));
      show(progress === 1 ? target : start + (target - start) * (1 - (1 - progress) ** 3));
      if (progress < 1) PlaylistGauge.animation = requestAnimationFrame(step);
    };
    PlaylistGauge.animation = requestAnimationFrame(step);
  }

  static describe() {
    const { rating } = PlaylistGauge;
    if (!rating) return "";
    const lines = DETAILS.map((key) => [key, rating[key]]);
    const notChecked = rating.total - rating.checked;
    const all = [["tracks", rating.total], ...lines, ...(notChecked > 0 ? [["notChecked", notChecked]] : [])];
    return all.map(([key, amount]) => `${t(`rating.${key}`)}: ${amount}`).join("\n");
  }
}
