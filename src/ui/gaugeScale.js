import { Colors, toChannels } from "../constants/theme.js";

const RED = toChannels(Colors.red);
const YELLOW = toChannels(Colors.yellow);
const GREEN = toChannels(Colors.green);
// To the eye red fills about 40% of the scale, yellow 35% and green 25%. Orange still looks red and lime already looks
// green, so yellow needs a wide part of its own and its blend into green starts late.
const COLOR_POINTS = [
  [27, RED],
  [45, YELLOW],
  [70, YELLOW],
  [88, GREEN],
];
const GRADIENT_STEP = 2;
// The round ends make the arc longer than the line it's drawn along. The scale includes them, so its end is where the
// colour really ends. Lengths are in percent of the line.
export const RADIUS = 40;
export const STROKE = 10;
const ROUND_END = (STROKE / 2 / (Math.PI * RADIUS)) * 100;
const SCALE = 1 + (2 * ROUND_END) / 100;

const toCss = (channels) => `rgb(${channels.map(Math.round).join(", ")})`;

// The colour at this point of the scale.
export function getArcColor(percent) {
  const end = COLOR_POINTS.findIndex(([position]) => percent <= position);
  if (end === 0) return toCss(COLOR_POINTS[0][1]);
  if (end === -1) return toCss(COLOR_POINTS.at(-1)[1]);
  const [startPosition, from] = COLOR_POINTS[end - 1];
  const [endPosition, to] = COLOR_POINTS[end];
  // Starts and ends slowly, so no edge is visible where a blend begins.
  const progress = (percent - startPosition) / (endPosition - startPosition);
  const share = progress * progress * (3 - 2 * progress);
  return toCss(from.map((value, channel) => value + (to[channel] - value) * share));
}

// The colours turn around the centre of the dial, so each takes exactly its share of the arc.
export function createGradient() {
  const toDegrees = (percent) => (percent * SCALE * 1.8).toFixed(2);
  const stops = [];
  for (let percent = 0; percent <= 100; percent += GRADIENT_STEP) {
    stops.push(`${getArcColor(percent)} ${toDegrees(percent)}deg`);
  }
  return `conic-gradient(from ${(270 - ROUND_END * 1.8).toFixed(2)}deg at 50px 50px, ${stops.join(", ")})`;
}

// How much of the line has to be drawn, so that the arc with its round ends shows this value.
export function getArcLength(percent) {
  return Math.max(0.01, percent * SCALE - 2 * ROUND_END);
}
