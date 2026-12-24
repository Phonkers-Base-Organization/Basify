import { Settings } from "./settings.js";

export const VerdictFlag = {
  blockedArtist: 1,
  blockedDistributor: 2,
  warning: 4,
  unknown: 8,
  noInfo: 16,
};

const LABEL_FLAGS = {
  blocked: VerdictFlag.blockedArtist,
  warning: VerdictFlag.warning,
  unknown: VerdictFlag.unknown,
  noInfo: VerdictFlag.noInfo,
};
const BLOCKED_FLAGS = VerdictFlag.blockedArtist | VerdictFlag.blockedDistributor;

// The skip filters from the settings, with the artist label and the flags that each of them stops.
const FILTERS = [
  { setting: "skipBlockedArtists", label: "blocked", flags: BLOCKED_FLAGS },
  { setting: "skipWarningArtists", label: "warning", flags: VerdictFlag.warning },
  { setting: "skipUnknownArtists", label: "unknown", flags: VerdictFlag.unknown },
];

function getActiveFilters() {
  const settings = Settings.get();
  return FILTERS.filter(({ setting }) => settings[setting]);
}

// The flags that count as blocked with the current skip filters.
export function getFilterMask() {
  return getActiveFilters().reduce((mask, { flags }) => mask | flags, 0);
}

// What is known about one track. `complete` is false while an artist, the label or the distributor list is missing.
export class Verdict {
  constructor(track, artists = [], distributors = [], complete = true) {
    this.track = track;
    this.artists = artists;
    this.distributors = distributors;
    this.complete = complete;
    this.labels = new Set(artists.flatMap((artist) => artist.labels));
    this.flags = distributors.length ? VerdictFlag.blockedDistributor : 0;
    for (const label of this.labels) this.flags |= LABEL_FLAGS[label] ?? 0;
  }

  shouldSkip() {
    return Settings.get().skipEnabled && (this.flags & getFilterMask()) !== 0;
  }

  getSkipReasons() {
    const labels = getActiveFilters().map(({ label }) => label);
    const distributors = labels.includes("blocked") ? this.distributors : [];
    return [
      ...distributors.map((name) => ({ name, label: "blockedDistributor" })),
      ...this.artists.flatMap((artist) =>
        artist.labels.filter((label) => labels.includes(label)).map((label) => ({ artist, label })),
      ),
    ];
  }

  // Status for the track's background. A warning artist keeps a yellow name, but the track itself stays green.
  getTheme() {
    if (this.flags & BLOCKED_FLAGS) return "blocked";
    if (this.labels.has("pride")) return "pride";
    if (this.labels.has("base")) return "base";
    if (this.labels.has("approved") || this.labels.has("warning")) return "approved";
    if (this.labels.has("unknown")) return "unknown";
    return this.labels.has("noInfo") ? "noInfo" : null;
  }
}
