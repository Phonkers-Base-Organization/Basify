import { Artist } from "../models/Artist.js";
import { Diagnostics } from "../spotify/diagnostics.js";
import { chunk } from "../utils/async.js";
import { Emitter } from "../utils/emitter.js";
import { Database } from "./database.js";
import { ARTISTS_PER_PAGE, ARTISTS_PER_REQUEST, PhonkersbaseApi, Priority } from "./phonkersbase.js";

const STORE = "artists";
const FULL_LIST_ID = "fullArtistList";
const HOUR_MS = 60 * 60 * 1000;
export const VISIBLE_MAX_AGE_MS = 24 * HOUR_MS;
export const PLAYLIST_MAX_AGE_MS = 7 * 24 * HOUR_MS;
const FULL_LIST_MAX_AGE_MS = 24 * HOUR_MS;
// Above this many missing artists, downloading the whole list takes fewer requests than asking for them.
const FULL_LIST_THRESHOLD = 2700;

export class ArtistStore {
  static changed = new Emitter();
  static artists = new Map();
  static inFlight = new Map();
  static fullListLoadedAt = null;
  static fullListDownload = null;

  static start() {
    Database.cleared.on(() => {
      ArtistStore.artists.clear();
      ArtistStore.fullListLoadedAt = 0;
    });
    // The saved list may have lost entries, so "missing from the list" no longer means "not in the database".
    Database.evicted.on(() => ArtistStore.setFullListDate(0));
  }

  static peek(id) {
    return ArtistStore.artists.get(id) || null;
  }

  // Loads artists from memory, disk or PhonkersBase, in that order. Outdated entries are returned at once and
  // refreshed in the background. Artists that could not be loaded are left out of the result.
  static async load(ids, { priority = Priority.visible, maxAgeMs = VISIBLE_MAX_AGE_MS, onProgress } = {}) {
    const uniqueIds = [...new Set(ids)].filter(Boolean);
    const notInMemory = uniqueIds.filter((id) => !ArtistStore.artists.has(id));
    if (notInMemory.length) {
      const saved = await Database.getMany(STORE, notInMemory);
      for (const [id, record] of saved) {
        if (!ArtistStore.artists.has(id)) ArtistStore.artists.set(id, new Artist(record));
      }
      onProgress?.();
    }

    const missing = uniqueIds.filter((id) => !ArtistStore.artists.has(id));
    const outdated = uniqueIds.filter((id) => {
      const artist = ArtistStore.artists.get(id);
      return artist && Date.now() - artist.updatedAt > maxAgeMs;
    });
    if (missing.length) await ArtistStore.request(missing, priority, onProgress);
    if (outdated.length) {
      ArtistStore.request(outdated, priority >= Priority.playlist ? Priority.background : priority);
    }

    const result = new Map();
    for (const id of uniqueIds) {
      const artist = ArtistStore.artists.get(id);
      if (artist) result.set(id, artist);
    }
    return result;
  }

  static async request(ids, priority, onProgress) {
    let remaining = ids;
    if (priority >= Priority.playlist) {
      if (remaining.length > FULL_LIST_THRESHOLD) await ArtistStore.downloadFullList(priority, onProgress);
      remaining = await ArtistStore.resolveFromFullList(remaining);
    }

    const waiting = new Set();
    const fresh = [];
    for (const id of remaining) {
      const current = ArtistStore.inFlight.get(id);
      if (current) {
        PhonkersbaseApi.prioritize(current.job, priority);
        waiting.add(current.done);
      } else {
        fresh.push(id);
      }
    }
    for (const part of chunk(fresh, ARTISTS_PER_REQUEST)) waiting.add(ArtistStore.requestBatch(part, priority));
    await Promise.all([...waiting].map((done) => done.then(() => onProgress?.())));
  }

  static requestBatch(ids, priority) {
    const job = PhonkersbaseApi.fetchArtists(ids, priority);
    const done = job.promise
      .then(
        ({ items }) => {
          const updatedAt = Date.now();
          const records = new Map(ids.map((id) => [id, Artist.notFoundRecord(id, updatedAt)]));
          for (const item of items) {
            if (records.has(item.spotifyId)) records.set(item.spotifyId, Artist.recordFromApi(item, updatedAt));
          }
          ArtistStore.save([...records.values()]);
        },
        // A failed request is already reported and saves nothing, so these artists are requested again next time.
        () => {},
      )
      .finally(() => ids.forEach((id) => ArtistStore.inFlight.delete(id)));
    ids.forEach((id) => ArtistStore.inFlight.set(id, { job, done }));
    return done;
  }

  static save(records) {
    for (const record of records) ArtistStore.artists.set(record.id, new Artist(record));
    Database.putMany(STORE, records);
    ArtistStore.changed.emit(new Set(records.map((record) => record.id)));
  }

  static async getFullListDate() {
    ArtistStore.fullListLoadedAt ??= (await Database.getMeta(FULL_LIST_ID))?.loadedAt || 0;
    return ArtistStore.fullListLoadedAt;
  }

  static setFullListDate(loadedAt) {
    ArtistStore.fullListLoadedAt = loadedAt;
    return Database.putMeta({ id: FULL_LIST_ID, loadedAt });
  }

  // While the full list is fresh, an artist that is neither in it nor saved is known to be missing.
  static async resolveFromFullList(ids) {
    const loadedAt = await ArtistStore.getFullListDate();
    if (Date.now() - loadedAt > FULL_LIST_MAX_AGE_MS) return ids;
    const absent = [];
    const remaining = [];
    for (const id of ids) {
      const artist = ArtistStore.artists.get(id);
      if (!artist) absent.push(Artist.notFoundRecord(id, loadedAt));
      else if (artist.updatedAt < loadedAt) remaining.push(id);
    }
    if (absent.length) ArtistStore.save(absent);
    return remaining;
  }

  static downloadFullList(priority, onProgress) {
    ArtistStore.fullListDownload ??= ArtistStore.runFullListDownload(priority, onProgress).finally(() => {
      ArtistStore.fullListDownload = null;
    });
    return ArtistStore.fullListDownload;
  }

  static async runFullListDownload(priority, onProgress) {
    if (Date.now() - (await ArtistStore.getFullListDate()) < FULL_LIST_MAX_AGE_MS) return;
    const seen = new Set();
    const savePage = ({ items }) => {
      const updatedAt = Date.now();
      items.forEach((item) => seen.add(item.id));
      ArtistStore.save(items.filter((item) => item.spotifyId).map((item) => Artist.recordFromApi(item, updatedAt)));
      onProgress?.();
    };
    try {
      const startedAt = Date.now();
      const firstPage = await PhonkersbaseApi.fetchArtistPage(0, priority).promise;
      savePage(firstPage);
      const total = firstPage.info?.total || 0;
      const pages = [];
      for (let offset = ARTISTS_PER_PAGE; offset < total; offset += ARTISTS_PER_PAGE) {
        pages.push(PhonkersbaseApi.fetchArtistPage(offset, priority).promise.then(savePage));
      }
      await Promise.all(pages);
      // An edit during the download can move an artist between pages. Then the list is not treated as complete.
      if (seen.size >= total) await ArtistStore.setFullListDate(startedAt);
    } catch (error) {
      Diagnostics.fail("Full artist list", error);
    }
  }
}
