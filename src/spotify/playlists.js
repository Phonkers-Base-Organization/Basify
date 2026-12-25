import { forEachLimit, withTimeout } from "../utils/async.js";
import { toTrack } from "./player.js";
import { createUri, isUri } from "./uri.js";

const PAGE_SIZE = 2000;
const TIMEOUT_MS = 30000;

async function fetchPage(uri, offset) {
  const api = Spicetify.Platform.PlaylistAPI;
  const page = await withTimeout(api.getContents(uri, { offset, limit: PAGE_SIZE }), TIMEOUT_MS, "Playlist request");
  if (!Array.isArray(page?.items)) throw new Error("Spotify returned no playlist content");
  return page;
}

// All tracks of a playlist, without podcast episodes.
export async function fetchPlaylistTracks(playlistId) {
  const uri = createUri("playlist", playlistId);
  const first = await fetchPage(uri, 0);
  const total = first.totalLength ?? first.items.length;
  const pages = [first.items];
  const pageSize = first.items.length;
  if (pageSize && pageSize < total) {
    const offsets = [];
    for (let offset = pageSize; offset < total; offset += pageSize) offsets.push(offset);
    await forEachLimit(offsets, 3, async (offset) => {
      pages[offset / pageSize] = (await fetchPage(uri, offset)).items.slice(0, pageSize);
    });
  }
  return pages
    .flat()
    .map((entry) => toTrack(entry.track || entry))
    .filter((track) => track && !isUri(track.uri, "episode"));
}
