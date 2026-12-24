import { withTimeout } from "../utils/async.js";

const SAMPLE_SIZE = 48;
const COLOR_STEP = 24;
const TIMEOUT_MS = 4000;
const MAX_REMEMBERED = 500;
const DARKEST = 25;
const BRIGHTEST = 235;
// For covers that are only black or only white.
const DARK_COVER = "rgb(48, 48, 48)";
const LIGHT_COVER = "rgb(168, 168, 168)";

const colors = new Map();

async function loadImage(url) {
  const image = new Image();
  const loaded = new Promise((resolve, reject) => {
    image.onload = resolve;
    image.onerror = () => reject(new Error("Cover could not be loaded"));
  });
  image.crossOrigin = "anonymous";
  image.src = url;
  await withTimeout(loaded, TIMEOUT_MS, "Loading a cover");
  return image;
}

// The most common colour of the cover. Similar colours count as one, and nearly black or white parts are left out.
function findDominantColor(image) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SAMPLE_SIZE;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(image, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
  const pixels = context.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data;
  const counts = new Map();
  let totalBrightness = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const channels = [...pixels.subarray(i, i + 3)];
    const brightness = channels.reduce((sum, value) => sum + value) / 3;
    totalBrightness += brightness;
    if (brightness < DARKEST || brightness > BRIGHTEST) continue;
    const color = channels.map((value) => Math.min(255, Math.round(value / COLOR_STEP) * COLOR_STEP)).join(", ");
    counts.set(color, (counts.get(color) || 0) + 1);
  }
  if (!counts.size) return totalBrightness / SAMPLE_SIZE ** 2 > 128 ? LIGHT_COVER : DARK_COVER;
  const [color] = [...counts].reduce((best, entry) => (entry[1] > best[1] ? entry : best));
  return `rgb(${color})`;
}

// Dominant colour of a cover, or null when the cover can't be loaded. Each cover is only analysed once.
export function getCoverColor(url) {
  if (!url) return Promise.resolve(null);
  if (!colors.has(url)) {
    if (colors.size >= MAX_REMEMBERED) colors.delete(colors.keys().next().value);
    const color = loadImage(url)
      .then(findDominantColor)
      .catch(() => {
        colors.delete(url);
        return null;
      });
    colors.set(url, color);
  }
  return colors.get(url);
}
