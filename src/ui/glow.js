import { getStatus } from "../constants/statuses.js";
import { fade } from "../constants/theme.js";

const GLOW_COLOR = "--basify-glow-color";

// The glass-like light of the playing bar and the right sidebar: a bright edge with a softer light inside.
export const createGlowColor = (percent) => fade(`var(${GLOW_COLOR})`, percent);
export const EDGE_GLOW = `inset 0 0 24px ${createGlowColor(45)}`;

export function setGlowColor(element, theme) {
  element.style.setProperty(GLOW_COLOR, getStatus(theme).color);
}
