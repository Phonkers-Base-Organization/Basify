import { AlbumStore } from "./albums.js";
import { ArtistStore, PLAYLIST_MAX_AGE_MS } from "./artists.js";
import { DistributorList } from "./distributors.js";
import { Priority } from "./phonkersbase.js";
import { Verdict } from "./verdict.js";

export class TrackAnalyzer {
  // Judges a track with everything that is already in memory, without waiting for anything.
  static peek(track) {
    const artists = [];
    let complete = true;
    for (const { id, name } of track.artists) {
      const artist = ArtistStore.peek(id);
      if (!artist) {
        complete = false;
        continue;
      }
      if (!artist.name) artist.name = name;
      artists.push(artist);
    }
    let distributors = null;
    if (track.albumUri) {
      const texts = AlbumStore.peek(track.albumUri);
      if (texts) distributors = DistributorList.match(texts);
      if (!distributors) complete = false;
    }
    return new Verdict(track, artists, distributors, complete);
  }

  // Loads what is missing. `onProgress` runs after each part arrives, so a decision never waits for the slower one.
  static async load(tracks, { priority = Priority.visible, onProgress } = {}) {
    const artistIds = tracks.flatMap((track) => track.artists.map((artist) => artist.id));
    const albumUris = tracks.map((track) => track.albumUri);
    const maxAgeMs = priority >= Priority.playlist ? PLAYLIST_MAX_AGE_MS : undefined;
    await Promise.all([
      ArtistStore.load(artistIds, { priority, maxAgeMs, onProgress }),
      AlbumStore.load(albumUris).then(() => onProgress?.()),
    ]);
  }
}
