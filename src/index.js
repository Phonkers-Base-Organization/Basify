import { ArtistPage } from "./controllers/artistPage.js";
import { NowPlaying } from "./controllers/nowPlaying.js";
import { PlayGuard } from "./controllers/playGuard.js";
import { PlaylistRating } from "./controllers/playlistRating.js";
import { Skipping } from "./controllers/skipping.js";
import { TrackRows } from "./controllers/trackRows.js";
import { AlbumStore } from "./services/albums.js";
import { ArtistStore } from "./services/artists.js";
import { Database } from "./services/database.js";
import { DistributorList } from "./services/distributors.js";
import { Settings } from "./services/settings.js";
import { Diagnostics } from "./spotify/diagnostics.js";
import { DomWatcher } from "./spotify/domWatcher.js";
import { Popups } from "./ui/Popups.js";
import { SettingsButton } from "./ui/SettingsButton.js";
import { SettingsWindow } from "./ui/SettingsWindow.js";
import { Tooltip } from "./ui/Tooltip.js";
import { runAfter, sleep } from "./utils/async.js";

const READY_CHECK_MS = 100;
// Lets the switch finish its movement before the page reloads.
const TURN_OFF_DELAY_MS = 300;

let isRunning = false;

function isInterfaceReady() {
  const { LocalStorage, Platform, React, ReactDOM, Topbar } = window.Spicetify ?? {};
  return Boolean(LocalStorage && Platform?.History && React && ReactDOM && Topbar);
}

function isPlayerReady() {
  return Boolean(Spicetify.Player?.data && Spicetify.Platform.PlayerAPI);
}

async function waitUntil(isReady) {
  while (!isReady()) await sleep(READY_CHECK_MS);
}

// One part that fails to start must not stop the others.
function start(name, task) {
  try {
    task();
  } catch (error) {
    Diagnostics.fail(name, error);
  }
}

function startFeatures() {
  isRunning = true;
  ArtistStore.start();
  AlbumStore.start();
  DistributorList.start();
  Settings.onChange("storageLimitMb", Database.enforceLimit);

  start("Popups", Popups.start);
  start("Playing track", NowPlaying.start);
  start("Skipping", Skipping.start);
  start("Play buttons", PlayGuard.start);
  start("Track rows", TrackRows.start);
  start("Artist page", ArtistPage.start);
  start("Playlist rating", PlaylistRating.start);
  DomWatcher.add(Tooltip.hideWhenTargetIsGone);
  start("Page updates", DomWatcher.start);
  if (Settings.updateNotice) start("Update notice", () => Popups.showUpdateNotice(SettingsWindow.open));
}

// Turning Basify off reloads Spotify's page, which then only gets the button. That removes every style, listener and
// unfinished task at once, and the music keeps playing. Turning it on needs no reload.
function applyPower() {
  if (Settings.get().enabled) {
    if (!isRunning) startFeatures();
  } else if (isRunning) {
    runAfter(TURN_OFF_DELAY_MS, () => {
      if (!Settings.get().enabled) location.reload();
    });
  }
}

async function main() {
  await waitUntil(isInterfaceReady);
  Settings.load();
  start("Settings button", SettingsButton.start);
  // Spotify can take several seconds to load the player, and longer when nothing was played yet.
  await waitUntil(isPlayerReady);
  Settings.onChange("enabled", applyPower);
  applyPower();
}

main();
