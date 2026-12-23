import { banSvg, crownSvg, starSvg, thumbsUpSvg, unknownSvg, warningSvg } from "./icons.js";

// Every colour of a status is set here. They follow the tags on phonkersbase.com:
// - `badgeColor`: background of the tags.
// - `nameColor`: brighter version for text on a dark background.
// - `glowColor`: glow of the playing bar and the right sidebar.
// - `sidebarNameColor`: replaces `nameColor` in the right sidebar, where some names would be hard to read on the glow.
export const Statuses = {
  pride: {
    textKey: "trust.pride",
    icon: crownSvg,
    badgeColor: "#264b61",
    nameColor: "#4aa3df",
    glowColor: "#4aa3df",
    shape: "crown",
  },
  base: {
    textKey: "trust.base",
    icon: starSvg,
    badgeColor: "#553995",
    nameColor: "#8f6cff",
    glowColor: "#8f6cff",
    sidebarNameColor: "#b7a0ff",
    shape: "star",
  },
  approved: {
    textKey: "trust.approved",
    icon: thumbsUpSvg,
    badgeColor: "#23593e",
    nameColor: "#1ed760",
    glowColor: "#1ed760",
    shape: "circle",
  },
  warning: {
    textKey: "trust.warning",
    icon: warningSvg,
    badgeColor: "#77471e",
    nameColor: "#f5c542",
    glowColor: "#f5c542",
    shape: "triangle",
  },
  blocked: {
    textKey: "trust.blocked",
    icon: banSvg,
    badgeColor: "#723433",
    nameColor: "#ff4d4d",
    glowColor: "#ff4d4d",
    shape: "square",
  },
  unknown: {
    textKey: "trust.unknown",
    icon: unknownSvg,
    badgeColor: "#2f2f2f",
    nameColor: "#b3b3b3",
    glowColor: "#b3b3b3",
    sidebarNameColor: "#c4c4c4",
    shape: "world",
  },
  noInfo: {
    textKey: "trust.noInfo",
    icon: unknownSvg,
    badgeColor: "#2f2f2f",
    nameColor: "#8a8a8a",
    glowColor: "#8a8a8a",
    sidebarNameColor: "#c4c4c4",
    shape: "world",
  },
  blockedDistributor: {
    textKey: "trust.blockedDistributor",
    icon: banSvg,
    badgeColor: "#723433",
    nameColor: "#ff4d4d",
    glowColor: "#ff4d4d",
    shape: "square",
  },
};

export function getStatus(label) {
  return Statuses[label] || Statuses.noInfo;
}
