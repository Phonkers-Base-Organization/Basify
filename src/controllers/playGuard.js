import { AlbumStore } from "../services/albums.js";
import { TrackAnalyzer } from "../services/analyzer.js";
import { ArtistStore } from "../services/artists.js";
import { DistributorList } from "../services/distributors.js";
import { Settings } from "../services/settings.js";
import { Verdict } from "../services/verdict.js";
import { SpotifyPlayer } from "../spotify/player.js";
import { SpotifyQueue } from "../spotify/queue.js";
import { createUri, isUri } from "../spotify/uri.js";
import { Popups } from "../ui/Popups.js";
import { Log } from "../utils/log.js";
import { NowPlaying } from "./nowPlaying.js";
import { PlaylistRating } from "./playlistRating.js";
import { Skipping } from "./skipping.js";
import { TrackRows } from "./trackRows.js";

const ARTIST_CONTEXT = /artist[:_](\w{22})/;

// Stops play commands for blocked tracks, and for artists, albums and playlists where everything is blocked. This covers
// the green button, double-clicks, the keyboard and menus. When the answer is not known yet, playback starts normally.
export class PlayGuard {
  static start() {
    SpotifyQueue.onPlayCommand({ play: PlayGuard.shouldCancel, resume: PlayGuard.shouldCancelResume });
  }

  // After Basify stopped because nothing can be played, continuing the same blocked track makes no sense.
  static shouldCancelResume() {
    const { track, verdict } = NowPlaying;
    const isStopped = track && Skipping.stoppedTrack === track;
    if (!isStopped || !verdict?.shouldSkip() || !SpotifyPlayer.isThisDevice()) return false;
    Popups.showNothingToPlay();
    return true;
  }

  static shouldCancel({ contextUri, track }) {
    if (!Settings.get().skipEnabled || !SpotifyPlayer.isThisDevice()) return false;
    try {
      return track ? PlayGuard.checkTrack(track) : PlayGuard.checkContext(contextUri);
    } catch (error) {
      Log.error("A play command could not be checked:", error);
      return false;
    }
  }

  static checkTrack({ uri, uid }) {
    const entry = PlaylistRating.playlist?.entries?.find(({ track }) => (uid ? track.uid === uid : track.uri === uri));
    const track = entry?.track || TrackRows.tracks.get(uri);
    const verdict = track && TrackAnalyzer.peek(track);
    if (!verdict?.shouldSkip()) return false;
    Popups.showBlockedTrack(verdict);
    return true;
  }

  static checkContext(contextUri) {
    if (isUri(contextUri, "track")) return PlayGuard.checkTrack({ uri: contextUri });
    const reasons = PlayGuard.getBlockedReasons(contextUri);
    if (!reasons) return false;
    Popups.showNothingToPlay(reasons);
    return true;
  }

  // Why everything in an artist, album or playlist is blocked, or null when something can be played or is unknown.
  static getBlockedReasons(contextUri) {
    const verdict = PlayGuard.judgeContext(contextUri);
    if (verdict) return verdict.shouldSkip() ? verdict.getSkipReasons() : null;
    const { playlist, rating } = PlaylistRating;
    const isOpenPlaylist = playlist && contextUri === createUri("playlist", playlist.id);
    return isOpenPlaylist && rating?.total && rating.blocked === rating.total ? [] : null;
  }

  // An artist or album is judged like a track that only has this artist or label.
  static judgeContext(contextUri) {
    const artist = ArtistStore.peek(contextUri.match(ARTIST_CONTEXT)?.[1]);
    if (artist) return new Verdict(null, [artist]);
    const texts = isUri(contextUri, "album") && AlbumStore.peek(contextUri);
    return texts ? new Verdict(null, [], DistributorList.match(texts) ?? []) : null;
  }
}
