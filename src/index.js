import { ArtistPage } from "./controllers/artistPage.js";
import { NowPlaying } from "./controllers/nowPlaying.js";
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
import { SettingsMenu } from "./ui/SettingsMenu.js";
import { sleep } from "./utils/async.js";

const READY_CHECK_MS = 100;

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

async function main() {
  while (!isSpotifyReady()) await sleep(READY_CHECK_MS);
  Settings.load();
  ArtistStore.start();
  AlbumStore.start();
  DistributorList.start();
  Settings.changed.on((_, changedKeys) => {
    if (changedKeys.has("storageLimitMb")) Database.enforceLimit();
  });

  start("Skipping", Skipping.start);
  start("Playing track", NowPlaying.start);
  start("Track rows", TrackRows.start);
  start("Artist page", ArtistPage.start);
  start("Playlist rating", PlaylistRating.start);
  start("Settings button", SettingsMenu.registerButton);
  start("Page updates", DomWatcher.start);
}

main();
