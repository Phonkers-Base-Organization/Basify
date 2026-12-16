// Everything that depends on Spotify's page structure. Only readable class names, links and roles are used here.
// Generated names such as "OINH5zA0pQyzffwo" change with every Spotify release.
export const Selectors = {
  nowPlayingBar: ".Root__now-playing-bar",
  nowPlayingBarTrack: ".main-nowPlayingBar-left",
  rightSidebar: ".Root__right-sidebar",
  rightSidebarPanel: ".Root__right-sidebar aside",
  trackHeader: ".main-trackInfo-overlay",
  mainView: ".main-view-container",
  trackRow: '[role="row"]',
  rowBadges: ".main-trackList-rowBadges",
  rowTitle: ".main-trackList-rowTitle",
  rowIndex: ".main-trackList-rowSectionIndex",
  pageHeader: ".main-entityHeader-container",
  pageHeaderText: ".main-entityHeader-headerText",
  pageHeaderTitle: ".main-entityHeader-title",
  artistLink: 'a[href^="/artist/"]',
  albumLink: 'a[href^="/album/"]',
};

const MAX_FIBER_STEPS = 12;
const TRACK_URI = /^spotify:(track|local|episode):/;

export function getLinkId(link) {
  return link.getAttribute("href").split("/")[2]?.split("?")[0] || null;
}

// Artist links of the playing track, in the bar and in the right sidebar. Links in other sidebar cards are left out.
export function getNowPlayingArtistLinks() {
  const areas = [Selectors.nowPlayingBarTrack, `${Selectors.rightSidebar} ${Selectors.trackHeader}`];
  return areas.flatMap((area) =>
    [...document.querySelectorAll(area)].flatMap((element) => [...element.querySelectorAll(Selectors.artistLink)]),
  );
}

export function getTrackRows() {
  return document.querySelectorAll(`${Selectors.mainView} ${Selectors.trackRow}`);
}

// Spotify keeps a row's track in its React data, whatever the sorting, filter or page type.
export function getRowTrackUri(row) {
  const element = row.firstElementChild;
  if (!element) return null;
  const key = Object.keys(element).find((name) => name.startsWith("__reactFiber$"));
  let fiber = key && element[key];
  for (let step = 0; fiber && step < MAX_FIBER_STEPS; step++) {
    const uri = fiber.memoizedProps?.uri;
    if (typeof uri === "string" && TRACK_URI.test(uri)) return uri;
    fiber = fiber.return;
  }
  return null;
}

export function getPageHeaderText() {
  const text = document.querySelector(`${Selectors.mainView} ${Selectors.pageHeader} ${Selectors.pageHeaderText}`);
  return text?.querySelector(Selectors.pageHeaderTitle) ? text : null;
}
