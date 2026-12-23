import { getGrowingHeaderCss } from "../spotify/dom.js";
import { BasifyI18n } from "../locales/index.js";
import { Tooltip } from "./Tooltip.js";
import { createElement, injectStyles } from "./styles.js";

const CARD_CLASS = "basify-gauge-card";
const RED = [255, 77, 77];
const YELLOW = [245, 197, 66];
const GREEN = [30, 215, 96];
const GREY = "#8a8a8a";
// To the eye red fills about 40% of the scale, yellow 35% and green 25%. Orange still looks red and lime already looks
// green, so yellow needs a wide part of its own and its blend into green starts late.
const COLOR_POINTS = [
  [27, RED],
  [45, YELLOW],
  [70, YELLOW],
  [88, GREEN],
];
const GRADIENT_STEP = 2;
const ZONES = [
  { from: 75, textKey: "rating.good" },
  { from: 40, textKey: "rating.mild" },
  { from: 0, textKey: "rating.bad" },
];
// The round ends make the arc longer than the line it's drawn along. The scale includes them, so its end is where the
// colour really ends. Lengths are in percent of the line.
const RADIUS = 40;
const STROKE = 10;
const ROUND_END = (STROKE / 2 / (Math.PI * RADIUS)) * 100;
const SCALE = 1 + (2 * ROUND_END) / 100;
const COUNT_DURATION_MS = 700;

const toCss = (color) => `rgb(${color.map(Math.round).join(", ")})`;

function getArcColor(percent) {
  if (percent <= COLOR_POINTS[0][0]) return COLOR_POINTS[0][1];
  for (let i = 1; i < COLOR_POINTS.length; i++) {
    const [start, from] = COLOR_POINTS[i - 1];
    const [end, to] = COLOR_POINTS[i];
    if (percent > end) continue;
    // Starts and ends slowly, so no edge is visible where a blend begins.
    const progress = (percent - start) / (end - start);
    const share = progress * progress * (3 - 2 * progress);
    return from.map((value, c) => value + (to[c] - value) * share);
  }
  return COLOR_POINTS.at(-1)[1];
}

// The colours turn around the centre of the dial, so each takes exactly its share of the arc.
function createGradient() {
  const toDegrees = (percent) => (percent * SCALE * 1.8).toFixed(2);
  const stops = [];
  for (let percent = 0; percent <= 100; percent += GRADIENT_STEP) {
    stops.push(`${toCss(getArcColor(percent))} ${toDegrees(percent)}deg`);
  }
  return `conic-gradient(from ${(270 - ROUND_END * 1.8).toFixed(2)}deg at 50px 50px, ${stops.join(", ")})`;
}

export class PlaylistGauge {
  static rating = null;
  static shownPercent = 0;
  static animation = null;

  static render(headerText, playlist, rating) {
    let card = headerText.querySelector(`:scope > .${CARD_CLASS}`);
    const signature = JSON.stringify([playlist.id, playlist.loading, rating, BasifyI18n.getLocale()]);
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
    PlaylistGauge.injectStyles();
    const card = createElement("div", CARD_CLASS);
    const arc = `d="M 10 50 A ${RADIUS} ${RADIUS} 0 0 1 90 50" fill="none" stroke-width="${STROKE}" stroke-linecap="round" pathLength="100"`;
    const dial = createElement("div", "basify-gauge-dial");
    dial.innerHTML = `
      <svg viewBox="0 0 100 56" aria-hidden="true">
        <mask id="basify-gauge-mask"><path class="basify-gauge-fill" ${arc} stroke="#ffffff"/></mask>
        <path ${arc} stroke="#2f2f2f"/>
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
    const { t } = BasifyI18n;
    const verdict = card.querySelector(".basify-gauge-verdict");
    const summary = card.querySelector(".basify-gauge-summary");
    const hasValue = Boolean(rating?.hasFilters && rating.percent !== null);
    card.classList.toggle("is-loading", playlist.loading && !hasValue);

    if (rating && !rating.hasFilters) {
      verdict.textContent = t("rating.noFilters");
      verdict.style.color = GREY;
      summary.textContent = t("rating.noFiltersHint");
    } else if (!hasValue) {
      verdict.textContent = t(playlist.loading ? "rating.checking" : "rating.unavailable");
      verdict.style.color = GREY;
      summary.textContent = "";
    } else {
      const zone = ZONES.find(({ from }) => rating.percent >= from);
      verdict.textContent = t(zone.textKey);
      const isPartial = playlist.loading && rating.checked < rating.total;
      summary.textContent = isPartial
        ? t("rating.progress", { checked: rating.checked, total: rating.total })
        : t("rating.summary", { blocked: rating.blocked, total: rating.total });
    }
    PlaylistGauge.animate(card, hasValue ? rating.percent : null);
  }

  static animate(card, target) {
    cancelAnimationFrame(PlaylistGauge.animation);
    const fill = card.querySelector(".basify-gauge-fill");
    const text = card.querySelector(".basify-gauge-percent");
    const verdict = card.querySelector(".basify-gauge-verdict");
    const show = (value) => {
      PlaylistGauge.shownPercent = value;
      fill.style.strokeDasharray = `${Math.max(0.01, value * SCALE - 2 * ROUND_END)} 200`;
      // A round line end would still be visible as a dot at zero.
      fill.style.visibility = value > 0 ? "visible" : "hidden";
      text.textContent = `${Math.floor(value)}%`;
      if (target !== null) verdict.style.color = toCss(getArcColor(value));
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
    const lines = [["rating.tracks", rating.total]];
    for (const key of ["blockedArtists", "blockedDistributors", "warning", "unknown", "noInfo"]) {
      lines.push([`rating.${key}`, rating[key]]);
    }
    if (rating.checked < rating.total) lines.push(["rating.notChecked", rating.total - rating.checked]);
    return lines.map(([key, amount]) => `${BasifyI18n.t(key)}: ${amount}`).join("\n");
  }

  static injectStyles() {
    injectStyles(
      "basify-gauge-style",
      `
      ${getGrowingHeaderCss(`.${CARD_CLASS}`)}
      .${CARD_CLASS} { display: flex; align-items: center; gap: 16px; width: fit-content; max-width: 100%; margin-top: 12px; padding: 12px 16px; border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 12px; background: rgba(16, 16, 16, 0.55); box-sizing: border-box; }
      .basify-gauge-dial { position: relative; flex: 0 0 auto; width: 92px; }
      .basify-gauge-dial svg { display: block; width: 100%; }
      .basify-gauge-colors { width: 100px; height: 56px; background: ${createGradient()}; }
      .basify-gauge-percent { position: absolute; inset: auto 0 -2px; color: #ffffff; font-size: 16px; font-weight: 700; line-height: 1.2; text-align: center; font-variant-numeric: tabular-nums; }
      .basify-gauge-texts { min-width: 0; }
      .basify-gauge-verdict { font-size: 16px; font-weight: 700; line-height: 1.3; }
      .basify-gauge-summary { color: #b3b3b3; font-size: 13px; font-weight: 500; line-height: 1.4; }
      .basify-gauge-summary:empty { display: none; }
      .${CARD_CLASS}.is-loading { animation: basify-gauge-loading 1.2s ease-in-out infinite alternate; }
      @keyframes basify-gauge-loading { from { opacity: 0.55; } to { opacity: 1; } }
      @media (prefers-reduced-motion: reduce) { .${CARD_CLASS}.is-loading { animation: none; } }
    `,
    );
  }
}
