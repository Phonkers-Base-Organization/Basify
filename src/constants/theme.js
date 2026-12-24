// Every colour Basify uses. Statuses, the gauge and all windows take theirs from here.
export const Colors = {
  white: "#ffffff",
  black: "#000000",
  textSoft: "#e3e8eb",
  textMuted: "#b3b3b3",
  textFaint: "#8a8a8a",

  background: "#101010",
  surface: "#242424",
  surfaceTop: "#2a2a2a",
  surfaceBottom: "#121212",
  neutral: "#2f2f2f",
  divider: "#333333",
  border: "#424242",
  control: "#4a4a4a",
  controlHover: "#555555",

  green: "#1ed760",
  yellow: "#f5c542",
  red: "#ff4d4d",
  blue: "#4aa3df",
  purple: "#8f6cff",
  purpleLight: "#b7a0ff",
  greyLight: "#c4c4c4",

  greenDark: "#23593e",
  yellowDark: "#77471e",
  redDark: "#723433",
  blueDark: "#264b61",
  purpleDark: "#553995",
};

// Colours of the Spicetify theme that is installed.
export const ThemeColors = {
  accent: `var(--spice-button, ${Colors.green})`,
  text: `var(--spice-text, ${Colors.white})`,
  subtext: `var(--spice-subtext, ${Colors.textMuted})`,
};

// A colour with the given opacity. Also works with CSS variables.
export function fade(color, percent) {
  return `color-mix(in srgb, ${color} ${percent}%, transparent)`;
}

// "#ff4d4d" as [255, 77, 77].
export function toChannels(hexColor) {
  return hexColor.match(/[\da-f]{2}/gi).map((channel) => parseInt(channel, 16));
}

export const CARD_RADIUS = 12;
// The corners of Spotify's own panels.
export const PANEL_RADIUS = 8;
export const CARD_SHADOW = `0 12px 40px ${fade(Colors.black, 45)}`;
export const FOCUS_RING = `outline: 2px solid ${Colors.white}; outline-offset: 2px;`;
export const REDUCED_MOTION = "@media (prefers-reduced-motion: reduce)";
