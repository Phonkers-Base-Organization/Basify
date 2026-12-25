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
  rowTitle: ".main-trackList-rowTitle",
  pageHeader: ".main-entityHeader-container",
  pageHeaderText: ".main-entityHeader-headerText",
  pageHeaderTitle: ".main-entityHeader-title",
  pageHeaderImage: '[data-testid="background-image"]',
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

// Spotify gives page headers a fixed height. This turns Spotify's own height into a minimum, so a header can grow when
// something is added to it. Only pages with a banner image have a tall header. That is recognised by the image itself,
// because the class for it isn't readable in every version of Spotify.
export function getGrowingHeaderCss(addedElementSelector) {
  const header = `${Selectors.pageHeader}:has(${addedElementSelector})`;
  const text = Selectors.pageHeaderText;
  return `
    ${header} { height: auto !important; min-height: max(min(30vh, var(--fluid-height, 0px)), var(--min-fluid-height, 186px)) !important; max-height: none !important; padding-top: 24px !important; }
    ${Selectors.mainView}:has(${Selectors.pageHeaderImage}) ${header} { min-height: 40vh !important; }
    ${header} :is(${text}, :has(> ${text}), :has(> * > ${text})) { height: auto !important; max-height: none !important; }
  `;
}
