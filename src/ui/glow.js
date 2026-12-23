// The glass-like light of the playing bar and the right sidebar: a bright edge with a softer light inside. Both read
// the colour of the playing track from `--basify-glow-color`.
export const createGlowColor = (percent) => `color-mix(in srgb, var(--basify-glow-color) ${percent}%, transparent)`;
export const EDGE_GLOW = `inset 0 0 24px ${createGlowColor(45)}`;
