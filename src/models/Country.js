import { getFlagUrl } from "../constants/links.js";

// Heights in which flat flags are available.
const FLAG_HEIGHTS = [20, 24, 40, 60, 80, 120, 240];

export class Country {
  constructor(countryCode) {
    this.countryCode = String(countryCode).toLowerCase();
  }

  createFlag(isEmoji, width, height) {
    const size = isEmoji ? `${width}x${height}` : `h${FLAG_HEIGHTS.find((available) => available >= height)}`;
    const img = document.createElement("img");
    img.src = getFlagUrl(size, this.countryCode);
    img.alt = this.countryCode;
    Object.assign(img.style, { width: `${width}px`, height: `${height}px`, verticalAlign: "middle" });
    return img;
  }
}
