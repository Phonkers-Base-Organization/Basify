const SAMPLE_SIZE = 48;
const COLOR_STEP = 24;
const TIMEOUT_MS = 4000;
const MAX_REMEMBERED = 500;
const colors = new Map();

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const timer = setTimeout(() => reject(new Error("Cover took too long to load")), TIMEOUT_MS);
    image.crossOrigin = "anonymous";
    image.onload = () => {
      clearTimeout(timer);
      resolve(image);
    };
    image.onerror = () => {
      clearTimeout(timer);
      reject(new Error("Cover could not be loaded"));
    };
    image.src = url;
  });
}

function findDominantColor(image) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SAMPLE_SIZE;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(image, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
  const pixels = context.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data;
  const counts = new Map();
  let average = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const rgb = [pixels[i], pixels[i + 1], pixels[i + 2]];
    const brightness = (rgb[0] + rgb[1] + rgb[2]) / 3;
    average += brightness;
    if (brightness < 25 || brightness > 235) continue;
    const color = rgb.map((value) => Math.min(255, Math.round(value / COLOR_STEP) * COLOR_STEP)).join(", ");
    counts.set(color, (counts.get(color) || 0) + 1);
  }
  if (counts.size) return `rgb(${[...counts].reduce((best, entry) => (entry[1] > best[1] ? entry : best))[0]})`;
  // The cover is only black or white.
  return average / (SAMPLE_SIZE * SAMPLE_SIZE) > 128 ? "rgb(168, 168, 168)" : "rgb(48, 48, 48)";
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
