import { banSvg, crownSvg, starSvg, thumbsUpSvg, unknownSvg, warningSvg } from "./icons.js";
import { Colors } from "./theme.js";

// They follow the tags on phonkersbase.com:
// - `badgeColor`: background of the tags.
// - `color`: brighter version for artist names, shapes and the glow of the playing bar and the right sidebar.
// - `sidebarNameColor`: replaces `color` for names in the right sidebar that would be hard to read on the glow.
// - `shape`: the mark next to an artist's name, either a simple shape or the status' own icon.
export const Statuses = {
  pride: {
    textKey: "trust.pride",
    icon: crownSvg,
    badgeColor: Colors.blueDark,
    color: Colors.blue,
    shape: "icon",
  },
  base: {
    textKey: "trust.base",
    icon: starSvg,
    badgeColor: Colors.purpleDark,
    color: Colors.purple,
    sidebarNameColor: Colors.purpleLight,
    shape: "icon",
  },
  approved: {
    textKey: "trust.approved",
    icon: thumbsUpSvg,
    badgeColor: Colors.greenDark,
    color: Colors.green,
    shape: "circle",
  },
  warning: {
    textKey: "trust.warning",
    icon: warningSvg,
    badgeColor: Colors.yellowDark,
    color: Colors.yellow,
    shape: "triangle",
  },
  blocked: {
    textKey: "trust.blocked",
    icon: banSvg,
    badgeColor: Colors.redDark,
    color: Colors.red,
    shape: "square",
  },
  unknown: {
    textKey: "trust.unknown",
    icon: unknownSvg,
    badgeColor: Colors.neutral,
    color: Colors.textMuted,
    sidebarNameColor: Colors.greyLight,
    shape: "icon",
  },
  noInfo: {
    textKey: "trust.noInfo",
    icon: unknownSvg,
    badgeColor: Colors.neutral,
    color: Colors.textFaint,
    sidebarNameColor: Colors.greyLight,
    shape: "icon",
  },
  blockedDistributor: {
    textKey: "trust.blockedDistributor",
    icon: banSvg,
    badgeColor: Colors.redDark,
    color: Colors.red,
    shape: "square",
  },
};

export function getStatus(label) {
  return Statuses[label] || Statuses.noInfo;
}
