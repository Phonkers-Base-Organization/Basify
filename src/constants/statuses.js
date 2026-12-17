import { banSvg, crownSvg, starSvg, thumbsUpSvg, unknownSvg, warningSvg } from "./icons.js";

// Colours follow the tags on phonkersbase.com. `nameColor` is a brighter version for text on a dark background.
export const Statuses = {
  pride: { textKey: "trust.pride", icon: crownSvg, badgeColor: "#264b61", nameColor: "#4aa3df", shape: "crown" },
  base: { textKey: "trust.base", icon: starSvg, badgeColor: "#553995", nameColor: "#8f6cff", shape: "star" },
  approved: {
    textKey: "trust.approved",
    icon: thumbsUpSvg,
    badgeColor: "#23593e",
    nameColor: "#1ed760",
    shape: "circle",
  },
  warning: {
    textKey: "trust.warning",
    icon: warningSvg,
    badgeColor: "#77471e",
    nameColor: "#f5c542",
    shape: "triangle",
  },
  blocked: { textKey: "trust.blocked", icon: banSvg, badgeColor: "#723433", nameColor: "#ff4d4d", shape: "square" },
  unknown: { textKey: "trust.unknown", icon: unknownSvg, badgeColor: "#2f2f2f", nameColor: "#b3b3b3", shape: "world" },
  noInfo: { textKey: "trust.noInfo", icon: unknownSvg, badgeColor: "#2f2f2f", nameColor: "#8a8a8a", shape: "world" },
  blockedDistributor: {
    textKey: "trust.blockedDistributor",
    icon: banSvg,
    badgeColor: "#723433",
    nameColor: "#ff4d4d",
    shape: "square",
  },
};

export function getStatus(label) {
  return Statuses[label] || Statuses.noInfo;
}
