import { TrackAnalyzer } from "../services/analyzer.js";
import { ArtistStore } from "../services/artists.js";
import { DistributorList } from "../services/distributors.js";
import { Priority } from "../services/phonkersbase.js";
import { PlaylistStore } from "../services/playlists.js";
import { Settings } from "../services/settings.js";
import { getFilterMask, VerdictFlag } from "../services/verdict.js";
import { Diagnostics } from "../spotify/diagnostics.js";
import { getPageHeaderText } from "../spotify/dom.js";
import { DomWatcher } from "../spotify/domWatcher.js";
import { getCurrentPage, onNavigate } from "../spotify/navigation.js";
import { fetchPlaylistTracks } from "../spotify/playlists.js";
import { PlaylistGauge } from "../ui/PlaylistGauge.js";

const PART = "Playlist rating";
const RECALCULATE_DELAY_MS = 250;

// Rating of the open playlist. The list of tracks is compared with the saved one each time the playlist is opened.
export class PlaylistRating {
  static playlist = null;
  static rating = null;
  static timer = null;

  static start() {
    onNavigate(PlaylistRating.open);
    ArtistStore.changed.on(PlaylistRating.schedule);
    DistributorList.changed.on(PlaylistRating.schedule);
    Settings.changed.on(PlaylistRating.recalculate);
    DomWatcher.add(PlaylistRating.render);
    PlaylistRating.open(getCurrentPage());
  }

  static async open({ type, id }) {
    const playlistId = type === "playlist" ? id : null;
    if (playlistId === (PlaylistRating.playlist?.id ?? null)) return;
    clearTimeout(PlaylistRating.timer);
    PlaylistRating.timer = null;
    PlaylistRating.rating = null;
    PlaylistGauge.remove();
    const playlist = playlistId && { id: playlistId, entries: null, flags: new Map(), loading: true };
    PlaylistRating.playlist = playlist;
    if (!playlist) return;

    PlaylistRating.render();
    try {
      await PlaylistRating.check(playlist);
      Diagnostics.ok(PART);
    } catch (error) {
      Diagnostics.fail(PART, error);
    }
    if (!PlaylistRating.isOpen(playlist)) return;
    playlist.loading = false;
    PlaylistRating.recalculate();
    if (playlist.entries) PlaylistStore.save(playlistId, playlist.flags);
  }

  static isOpen(playlist) {
    return PlaylistRating.playlist === playlist;
  }

  // Shows the saved rating at once, then compares the playlist with it. New tracks are checked first.
  static async check(playlist) {
    const contents = fetchPlaylistTracks(playlist.id);
    // An error is handled where the contents are awaited.
    contents.catch(() => {});
    playlist.flags = await PlaylistStore.load(playlist.id);
    if (!PlaylistRating.isOpen(playlist)) return;
    PlaylistRating.recalculate();
    const tracks = await contents;
    if (!PlaylistRating.isOpen(playlist)) return;
    playlist.entries = tracks.map((track, index) => ({ key: track.uid || `${index}:${track.uri}`, track }));

    const added = [];
    const known = [];
    for (const { key, track } of playlist.entries) (playlist.flags.has(key) ? known : added).push(track);
    PlaylistRating.recalculate();
    const onProgress = PlaylistRating.schedule;
    await TrackAnalyzer.load(added, { priority: Priority.playlist, onProgress });
    await TrackAnalyzer.load(known, { priority: Priority.background, onProgress });
  }

  static schedule() {
    if (!PlaylistRating.playlist || PlaylistRating.timer) return;
    PlaylistRating.timer = setTimeout(PlaylistRating.recalculate, RECALCULATE_DELAY_MS);
  }

  static recalculate() {
    clearTimeout(PlaylistRating.timer);
    PlaylistRating.timer = null;
    const { playlist } = PlaylistRating;
    if (!playlist) return;
    if (playlist.entries) PlaylistRating.updateFlags(playlist);
    const total = playlist.entries?.length ?? playlist.flags.size;
    PlaylistRating.rating = PlaylistRating.rate(playlist.flags, total);
    PlaylistRating.render();
  }

  // Earlier results stay in use until a track has been checked again.
  static updateFlags(playlist) {
    const flags = new Map();
    for (const { key, track } of playlist.entries) {
      const verdict = TrackAnalyzer.peek(track);
      const previous = playlist.flags.get(key);
      if (verdict.complete) flags.set(key, verdict.flags);
      else if (previous !== undefined) flags.set(key, previous);
    }
    playlist.flags = flags;
  }

  static rate(flagsByKey, total) {
    const mask = getFilterMask();
    const allFlags = [...flagsByKey.values()];
    const count = (wanted) => allFlags.filter((flags) => flags & wanted).length;
    const checked = allFlags.length;
    const blocked = count(mask);
    return {
      hasFilters: mask !== 0,
      total,
      checked,
      blocked,
      percent: checked ? Math.floor(((checked - blocked) / checked) * 100) : null,
      blockedArtists: count(VerdictFlag.blockedArtist),
      blockedDistributors: count(VerdictFlag.blockedDistributor),
      warning: count(VerdictFlag.warning),
      unknown: count(VerdictFlag.unknown),
      noInfo: count(VerdictFlag.noInfo),
    };
  }

  static render() {
    const { playlist, rating } = PlaylistRating;
    if (!playlist || !Settings.get().showPlaylistRating) {
      PlaylistGauge.remove();
      return;
    }
    const headerText = getPageHeaderText();
    if (headerText) PlaylistGauge.render(headerText, playlist, rating);
  }
}
