import { Settings } from "./settings.js";

export const VerdictFlag = {
  blockedArtist: 1,
  blockedDistributor: 2,
  warning: 4,
  unknown: 8,
  noInfo: 16,
};

// The flags that count as blocked with the current skip filters.
export function getFilterMask(settings = Settings.get()) {
  let mask = 0;
  if (settings.skipBlockedArtists) mask |= VerdictFlag.blockedArtist | VerdictFlag.blockedDistributor;
  if (settings.skipWarningArtists) mask |= VerdictFlag.warning;
  if (settings.skipUnknownArtists) mask |= VerdictFlag.unknown;
  return mask;
}

// What is known about one track. `complete` is false while an artist, the label or the distributor list is missing.
export class Verdict {
  constructor(track, artists, distributors, complete) {
    this.track = track;
    this.artists = artists;
    this.distributors = distributors || [];
    this.complete = complete;
    this.flags = this.computeFlags();
  }

  computeFlags() {
    let flags = this.distributors.length ? VerdictFlag.blockedDistributor : 0;
    for (const { labels } of this.artists) {
      if (labels.includes("blocked")) flags |= VerdictFlag.blockedArtist;
      if (labels.includes("warning")) flags |= VerdictFlag.warning;
      if (labels.includes("unknown")) flags |= VerdictFlag.unknown;
      if (labels.includes("noInfo")) flags |= VerdictFlag.noInfo;
    }
    return flags;
  }

  isFiltered(settings = Settings.get()) {
    return (this.flags & getFilterMask(settings)) !== 0;
  }

  shouldSkip(settings = Settings.get()) {
    return settings.skipEnabled && this.isFiltered(settings);
  }

  getSkipReasons(settings = Settings.get()) {
    const reasons = [];
    if (settings.skipBlockedArtists) {
      for (const name of this.distributors) reasons.push({ type: "distributor", name, label: "blockedDistributor" });
    }
    const filters = {
      blocked: settings.skipBlockedArtists,
      warning: settings.skipWarningArtists,
      unknown: settings.skipUnknownArtists,
    };
    for (const artist of this.artists) {
      for (const label of artist.labels) {
        if (filters[label]) reasons.push({ type: "artist", artist, label });
      }
    }
    return reasons;
  }

  // Status for the track's background. A warning artist keeps a yellow name, but the track itself stays green.
  getTheme() {
    if (this.flags & (VerdictFlag.blockedArtist | VerdictFlag.blockedDistributor)) return "blocked";
    const labels = new Set(this.artists.flatMap((artist) => artist.labels));
    for (const theme of ["pride", "base"]) {
      if (labels.has(theme)) return theme;
    }
    if (labels.has("approved") || labels.has("warning")) return "approved";
    return labels.has("unknown") ? "unknown" : labels.has("noInfo") ? "noInfo" : null;
  }
}
