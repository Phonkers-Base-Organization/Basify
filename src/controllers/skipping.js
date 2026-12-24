import { TrackAnalyzer } from "../services/analyzer.js";
import { ArtistStore } from "../services/artists.js";
import { DistributorList } from "../services/distributors.js";
import { Priority } from "../services/phonkersbase.js";
import { Settings } from "../services/settings.js";
import { getCoverColor } from "../spotify/coverColor.js";
import { SpotifyPlayer } from "../spotify/player.js";
import { PREVIEW_TIMEOUT_MS, SpotifyQueue } from "../spotify/queue.js";
import { Popups } from "../ui/Popups.js";
import { runAfter, waitForEvent } from "../utils/async.js";
import { Log } from "../utils/log.js";
import { NowPlaying } from "./nowPlaying.js";
import { SkipSession } from "./skipSession.js";

const DEVICE_CHECK_MS = 2000;
const SEARCH_TIMEOUT_MS = 10000;
const QUEUE_CHECK_MS = 500;
const URGENT_TRACKS = 5;
// How many tracks of a changed queue Spotify keeps.
const KEPT_TRACKS = 50;
// Spotify reports a new queue in several steps. It's only changed after the reports have stopped for this long.
const CLEAN_DELAY_MS = 150;
// How long a skip may take before it counts as ignored by Spotify.
const SKIP_TIMEOUT_MS = 2500;
const PAUSE_CHECK_MS = 300;

// Skips blocked tracks in two ways that never run at the same time:
// - Upcoming ones are removed from the queue, so they are never heard. This never changes what is playing.
// - One that is already playing is skipped with a single jump to the next allowed track.
export class Skipping {
  static session = null;
  static previousTrack = null;
  // The last track that was playing although it's blocked.
  static handledTrack = null;
  // The blocked track on which Basify paused, because nothing else can be played.
  static stoppedTrack = null;
  static isSkipping = false;
  static cancelClean = null;
  static cleaning = null;

  static start() {
    Skipping.session = new SkipSession(null);
    NowPlaying.judged.on(Skipping.check);
    NowPlaying.started.on(Skipping.trackStarted);
    SpotifyQueue.start();
    SpotifyQueue.changed.on(Skipping.clean);
    // Spotify builds a new queue after a play command, and nothing was skipped on the way to the chosen track.
    SpotifyQueue.playStarted.on(() => {
      Skipping.session = new SkipSession(null);
    });
    ArtistStore.changed.on(Skipping.clean);
    DistributorList.changed.on(Skipping.reset);
    Settings.changed.on((_, changedKeys) => {
      if ([...changedKeys].some((key) => key.startsWith("skip"))) Skipping.reset();
    });
    // Playback can move to this computer from another device without any event.
    setInterval(Skipping.checkAgain, DEVICE_CHECK_MS);
    if (NowPlaying.track) Skipping.trackStarted(NowPlaying.track);
    Skipping.checkAgain();
  }

  static reset() {
    Skipping.session = new SkipSession(SpotifyPlayer.getContextUri());
    Skipping.handledTrack = null;
    Skipping.stoppedTrack = null;
    Skipping.clean();
    Skipping.checkAgain();
  }

  static checkAgain() {
    if (NowPlaying.verdict) Skipping.check(NowPlaying.verdict);
  }

  static trackStarted(track) {
    SpotifyQueue.expectChange();
    const previous = Skipping.previousTrack;
    Skipping.previousTrack = track;
    // Skips in a row belong together. A track that was allowed to play ends the row.
    if (!previous || Skipping.handledTrack !== previous) Popups.endRun();
    if (previous) {
      const passed = Skipping.session.takePassed(previous, track);
      passed.filter((verdict) => verdict.shouldSkip()).forEach(Popups.showSkip);
    }

    const contextUri = SpotifyPlayer.getContextUri();
    if (contextUri !== Skipping.session.contextUri) Skipping.session = new SkipSession(contextUri);
    Skipping.clean();
  }

  // Runs whenever something new is known about the playing track.
  static check(verdict) {
    const { track } = verdict;
    if (!verdict.shouldSkip()) {
      if (verdict.complete) Skipping.session.hasAllowed = true;
      return;
    }
    if (Skipping.isSkipping || !SpotifyPlayer.isCurrentTrack(track.uri) || !SpotifyPlayer.isPlayingHere()) return;
    if (Skipping.stoppedTrack === track) {
      Skipping.stop(track);
      return;
    }
    if (Skipping.handledTrack !== track) {
      Skipping.handledTrack = track;
      Popups.showSkip(verdict);
    }
    Skipping.skip(track);
  }

  // Nothing else touches playback or the queue until Spotify has left the blocked track.
  static async skip(track) {
    Skipping.isSkipping = true;
    try {
      let target = Skipping.findAllowed(track);
      const isSearching = !target;
      if (isSearching) {
        // Playback stays paused while looking further.
        SpotifyPlayer.pause();
        target = await Skipping.search(track);
      }
      if (!Skipping.isStillPlaying(track)) return;
      if (!target) {
        Skipping.stop(track);
        return;
      }
      await Skipping.jump(track, target);
      if (isSearching) SpotifyPlayer.resume();
    } catch (error) {
      Log.error("The track could not be skipped:", error);
    } finally {
      Skipping.isSkipping = false;
      Skipping.clean();
      // The next track may be blocked as well.
      if (Skipping.stoppedTrack !== track) Skipping.checkAgain();
    }
  }

  static async jump(track, target) {
    Skipping.session.addJump(track, target.track, target.upcoming);
    const left = waitForEvent(NowPlaying.started, SKIP_TIMEOUT_MS, () => !Skipping.isStillPlaying(track));
    await SpotifyQueue.jumpTo(target.track);
    await left;
  }

  // Recommendations don't replace an artist or playlist in which everything is blocked.
  static canPlay(track) {
    if (track.isAutoplay && !Skipping.session.hasAllowed) return false;
    return !TrackAnalyzer.peek(track).shouldSkip();
  }

  // The first allowed track after this one, together with the queue it was found in.
  static findAllowed(track) {
    const upcoming = SpotifyQueue.getUpcoming(track);
    const allowed = upcoming.find(Skipping.canPlay);
    return allowed ? { track: allowed, upcoming } : null;
  }

  // Spotify only lists the next tracks. While all of them are blocked, removing them brings the ones after them.
  static async search(track) {
    const deadline = Date.now() + SEARCH_TIMEOUT_MS;
    while (Date.now() < deadline && Skipping.isStillPlaying(track)) {
      const target = Skipping.findAllowed(track);
      if (target) return target;
      const upcoming = SpotifyQueue.getUpcoming(track);
      if (!SpotifyQueue.isComplete(upcoming)) {
        await SpotifyQueue.waitForChange(QUEUE_CHECK_MS);
        continue;
      }
      if (!upcoming.length || upcoming[0].isAutoplay || Skipping.session.isRepeating(upcoming)) return null;
      if (!(await Skipping.removeBlocked(track, upcoming))) return null;
    }
    return null;
  }

  static isStillPlaying(track) {
    return NowPlaying.track === track;
  }

  static stop(track) {
    Skipping.stoppedTrack = track;
    SpotifyPlayer.pause();
    Popups.showNothingToPlay();
    // Spotify can ignore a pause that arrives while it is still starting a track.
    runAfter(PAUSE_CHECK_MS, () => {
      const isStopped = Skipping.stoppedTrack === track && Skipping.isStillPlaying(track);
      if (isStopped && SpotifyPlayer.isPlayingHere()) SpotifyPlayer.pause();
    });
  }

  // Checks the queue once nothing has changed for a moment.
  static clean() {
    Skipping.cancelClean?.();
    Skipping.cancelClean = runAfter(CLEAN_DELAY_MS, () => {
      Skipping.cancelClean = null;
      if (Skipping.cleaning) {
        Skipping.cleaning.then(Skipping.clean);
        return;
      }
      Skipping.cleaning = Skipping.cleanOnce()
        .catch((error) => Log.error("The play queue could not be checked:", error))
        .finally(() => {
          Skipping.cleaning = null;
        });
    });
  }

  static async cleanOnce() {
    // A blocked track that is playing gets skipped first. Cleaning continues afterwards.
    if (Skipping.isSkipping || !Settings.get().skipEnabled || !SpotifyPlayer.isThisDevice()) return;
    const current = SpotifyPlayer.getCurrentTrack();
    const upcoming = current ? SpotifyQueue.getUpcoming(current) : [];
    if (!upcoming.length) return;

    const { session } = Skipping;
    session.updateShuffle();
    session.setNext(current, upcoming[0]);
    const verdicts = upcoming.map(TrackAnalyzer.peek);
    Skipping.loadUnknown(verdicts);
    if (verdicts.some((verdict) => verdict.complete && !verdict.track.isAutoplay && !verdict.shouldSkip())) {
      session.hasAllowed = true;
    }
    if (!SpotifyQueue.isComplete(upcoming)) {
      runAfter(PREVIEW_TIMEOUT_MS, Skipping.clean);
      return;
    }
    let count = Skipping.countRemovable(verdicts);
    // When nothing allowed is left, everything can go, unless it only comes back.
    if (!count && !session.isRepeating(upcoming)) count = upcoming.length;
    await Skipping.removeBlocked(current, upcoming.slice(0, count));
  }

  // After a change Spotify only keeps the start of the queue and fills it up again after the last kept track. Blocked
  // tracks after that one would come back, so they are removed later, when playback gets closer to them.
  static countRemovable(verdicts) {
    const allowed = verdicts.filter((verdict) => !verdict.shouldSkip());
    const lastKept = allowed.slice(0, KEPT_TRACKS).at(-1);
    return verdicts.indexOf(lastKept) + 1;
  }

  static async removeBlocked(current, upcoming) {
    const { session } = Skipping;
    const blocked = upcoming.filter((track) => TrackAnalyzer.peek(track).shouldSkip());
    if (!blocked.length) return false;
    // Their popups need the colours later.
    for (const { imageUrl } of blocked) getCoverColor(imageUrl);
    if (!(await SpotifyQueue.remove(blocked, current))) return false;
    session.addRemoved(current, upcoming, new Set(blocked));
    return true;
  }

  static loadUnknown(verdicts) {
    const { requested } = Skipping.session;
    const unknown = verdicts
      .filter(({ complete, track }) => !complete && !requested.has(track.uri))
      .map(({ track }) => track);
    if (!unknown.length) return;
    for (const { uri } of unknown) requested.add(uri);
    const onProgress = () => {
      // The answer about the playing track can arrive with the answers about the next ones.
      if (NowPlaying.verdict && !NowPlaying.verdict.complete) NowPlaying.judge();
      Skipping.clean();
    };
    TrackAnalyzer.load(unknown.slice(0, URGENT_TRACKS), { priority: Priority.playing, onProgress });
    TrackAnalyzer.load(unknown.slice(URGENT_TRACKS), { priority: Priority.visible, onProgress });
  }
}
