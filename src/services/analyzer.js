import { AlbumStore } from "./albums.js";
import { ArtistStore, PLAYLIST_MAX_AGE_MS } from "./artists.js";
import { DistributorList } from "./distributors.js";
import { Priority } from "./phonkersbase.js";
import { Verdict } from "./verdict.js";

export class TrackAnalyzer {
  // Judges a track with everything that is already in memory, without waiting for anything.
  static peek(track) {
    const artists = track.artists.map(({ id, name }) => ArtistStore.peek(id, name)).filter(Boolean);
    const texts = track.albumUri && AlbumStore.peek(track.albumUri);
    const distributors = texts ? DistributorList.match(texts) : null;
    const areArtistsKnown = artists.length === track.artists.length;
    const isLabelKnown = !track.albumUri || distributors !== null;
    return new Verdict(track, artists, distributors ?? [], areArtistsKnown && isLabelKnown);
  }

  // Loads what is missing. `onProgress` runs after each part arrives, so a decision never waits for the slower one.
  static async load(tracks, { priority = Priority.visible, onProgress } = {}) {
    if (!tracks.length) return;
    const artistIds = tracks.flatMap((track) => track.artists.map((artist) => artist.id));
    const albumUris = tracks.map((track) => track.albumUri);
    const maxAgeMs = priority >= Priority.playlist ? PLAYLIST_MAX_AGE_MS : undefined;
    await Promise.all([
      ArtistStore.load(artistIds, { priority, maxAgeMs, onProgress }),
      AlbumStore.load(albumUris).then(() => onProgress?.()),
    ]);
  }
}
