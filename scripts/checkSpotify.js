// Checks the installed Spotify for everything Basify relies on. Run it after a Spotify update: npm run check:spotify
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { getSpicetifyDir } from "./spicetifyDir.js";
import { Selectors } from "../src/spotify/dom.js";

const home = homedir();
const classNames = (...selectors) => [...new Set(selectors.join(" ").match(/(?<=\.)[\w-]+/g))];

// Every part of Basify with the names it needs in Spotify's code.
const REQUIREMENTS = {
  "Playing bar": classNames(Selectors.nowPlayingBar, Selectors.nowPlayingBarTrack),
  "Right sidebar": classNames(Selectors.rightSidebar, Selectors.trackHeader),
  "Track rows": classNames(Selectors.mainView, Selectors.rowBadges, Selectors.rowTitle, Selectors.rowIndex),
  "Page headers (artist info, playlist rating)": [
    ...classNames(Selectors.pageHeader, Selectors.pageHeaderText, Selectors.pageHeaderTitle),
    "main-entityHeader-containerNormal",
    "--fluid-height",
    "--min-fluid-height",
  ],
  "Album labels and track details": ["_metadataExtensionsAPI", "getAlbum", "albumUnion"],
  "Playlist contents": ["getContents", "totalLength"],
  "Removing tracks from the play queue": ["queue_update", "nextUp", "removeFromPlaybackQueue", "skipToNext"],
  "Checking play commands": ["emitPlaySync", "emitResumeSync"],
  "This device check": ["ConnectAPI", "activeDevice"],
};

function getSpotifyFolders() {
  const folders = [];
  if (process.env.SPOTIFY_PATH) folders.push(process.env.SPOTIFY_PATH);
  const config = join(getSpicetifyDir(), "config-xpui.ini");
  const configured = existsSync(config) && readFileSync(config, "utf8").match(/^\s*spotify_path\s*=\s*(.+?)\s*$/m)?.[1];
  if (configured) folders.push(configured);
  folders.push(
    "/Applications/Spotify.app/Contents/Resources",
    join(home, "Applications/Spotify.app/Contents/Resources"),
  );
  if (process.env.APPDATA) folders.push(join(process.env.APPDATA, "Spotify"));
  folders.push(
    "/usr/share/spotify",
    "/opt/spotify",
    join(home, ".local/share/spotify-launcher/install/usr/share/spotify"),
  );
  return folders;
}

function readCode(folder) {
  const files = readdirSync(folder, { recursive: true, withFileTypes: true });
  return files
    .filter((file) => file.isFile() && /\.(js|css)$/.test(file.name))
    .map((file) => join(file.parentPath, file.name))
    .filter((path) => !/[\\/](extensions|helper)[\\/]|spicetify-routes-/.test(path))
    .map((path) => readFileSync(path, "utf8"));
}

const apps = getSpotifyFolders()
  .map((folder) => join(folder, "Apps"))
  .find(existsSync);
if (!apps) {
  console.error("Spotify was not found. Set SPOTIFY_PATH to the folder that contains Spotify's Apps folder.");
  process.exit(2);
}
const pageFolder = join(apps, "xpui");
if (!existsSync(pageFolder)) {
  console.error(`Spotify's code is still packed in ${apps}. Run "spicetify backup apply" first, then check again.`);
  process.exit(2);
}

const code = readCode(pageFolder);
const isPresent = (name) => {
  const pattern = new RegExp(`(?<![\\w-])${name}(?![\\w-])`);
  return code.some((text) => text.includes(name) && pattern.test(text));
};

console.log(`Checking ${pageFolder}\n`);
let missingCount = 0;
for (const [part, names] of Object.entries(REQUIREMENTS)) {
  const missing = names.filter((name) => !isPresent(name));
  missingCount += missing.length;
  console.log(missing.length ? `✗ ${part}\n    missing: ${missing.join(", ")}` : `✓ ${part}`);
}
console.log(
  missingCount
    ? "\nSpotify changed something Basify relies on. The names to update are in src/spotify/."
    : "\nEverything Basify relies on is there. How it behaves is shown in Basify's settings, under Diagnostics.",
);
process.exit(missingCount ? 1 : 0);
