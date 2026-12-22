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
import { SettingsMenu } from "./ui/SettingsMenu.js";
import { runAfter, sleep } from "./utils/async.js";

const READY_CHECK_MS = 100;
// Lets the switch finish its movement before the page reloads.
const TURN_OFF_DELAY_MS = 300;

let isRunning = false;

function isSpotifyReady() {
  return Boolean(
    window.Spicetify?.Player?.data &&
    Spicetify.Platform?.History &&
    Spicetify.Platform.PlayerAPI &&
    Spicetify.LocalStorage &&
    Spicetify.React &&
    Spicetify.ReactDOM &&
    Spicetify.Topbar,
  );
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
  Settings.changed.on((_, changedKeys) => {
    if (changedKeys.has("storageLimitMb")) Database.enforceLimit();
  });

  start("Popups", Popups.start);
  start("Playing track", NowPlaying.start);
  start("Skipping", Skipping.start);
  start("Play buttons", PlayGuard.start);
  start("Track rows", TrackRows.start);
  start("Artist page", ArtistPage.start);
  start("Playlist rating", PlaylistRating.start);
  start("Page updates", DomWatcher.start);
  if (Settings.updateNotice) start("Update notice", () => Popups.showUpdateNotice(SettingsMenu.open));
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
  while (!isSpotifyReady()) await sleep(READY_CHECK_MS);
  Settings.load();
  start("Settings button", SettingsMenu.registerButton);
  Settings.changed.on((_, changedKeys) => {
    if (changedKeys.has("enabled")) applyPower();
  });
  applyPower();
}

main();
