import { DAY_MS } from "../constants/time.js";
import { fetchAlbumTexts } from "../spotify/metadata.js";
import { isUri } from "../spotify/uri.js";
import { Database } from "./database.js";

const STORE = "albums";
const MAX_AGE_MS = 30 * DAY_MS;

// Label and copyright texts of albums. They are saved per album, because many tracks share one.
export class AlbumStore {
  static albums = new Map();
  static inFlight = new Map();

  static start() {
    Database.cleared.on(() => AlbumStore.albums.clear());
  }

  static peek(uri) {
    return AlbumStore.albums.get(uri)?.texts || null;
  }

  // Albums that could not be loaded are not saved, so they are requested again next time.
  static async load(uris) {
    const uniqueUris = [...new Set(uris)].filter((uri) => isUri(uri, "album"));
    const notInMemory = uniqueUris.filter((uri) => !AlbumStore.albums.has(uri));
    for (const [uri, record] of await Database.getMany(STORE, notInMemory)) AlbumStore.albums.set(uri, record);

    const missing = uniqueUris.filter((uri) => !AlbumStore.albums.has(uri));
    const outdated = uniqueUris.filter((uri) => Date.now() - AlbumStore.albums.get(uri)?.updatedAt > MAX_AGE_MS);
    if (missing.length) await AlbumStore.request(missing);
    if (outdated.length) AlbumStore.request(outdated);
  }

  static async request(uris) {
    const fresh = uris.filter((uri) => !AlbumStore.inFlight.has(uri));
    if (fresh.length) {
      const done = fetchAlbumTexts(fresh)
        .then((textsByUri) => {
          const updatedAt = Date.now();
          const records = [...textsByUri].map(([id, texts]) => ({ id, texts, updatedAt }));
          for (const record of records) AlbumStore.albums.set(record.id, record);
          Database.putMany(STORE, records);
        })
        .finally(() => fresh.forEach((uri) => AlbumStore.inFlight.delete(uri)));
      fresh.forEach((uri) => AlbumStore.inFlight.set(uri, done));
    }
    await Promise.all(new Set(uris.map((uri) => AlbumStore.inFlight.get(uri))));
  }
}
