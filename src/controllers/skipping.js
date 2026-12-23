import { TrackAnalyzer } from "../services/analyzer.js";
import { ArtistStore } from "../services/artists.js";
import { DistributorList } from "../services/distributors.js";
import { Priority } from "../services/phonkersbase.js";
import { Settings } from "../services/settings.js";
import { getCoverColor } from "../spotify/coverColor.js";
import { SpotifyPlayer } from "../spotify/player.js";
import { PREVIEW_TIMEOUT_MS, SpotifyQueue } from "../spotify/queue.js";
import { Popups } from "../ui/Popups.js";
import { runAfter } from "../utils/async.js";
import { NowPlaying } from "./nowPlaying.js";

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

const keyOf = (track) => track.uid || track.uri;

// What has happened in the artist, album or playlist that is playing now.
function createSession(contextUri) {
  return {
    contextUri,
    requested: new Set(),
    removed: new Set(),
    // Blocked tracks that will not be heard, by the track that plays before them. Their popups appear when playback
    // passes them.
    passedAfter: new Map(),
    // Which track follows which one in the queue.
    nextAfter: new Map(),
    isShuffled: SpotifyPlayer.isShuffled(),
    hasAllowed: false,
  };
}

// Skips blocked tracks in two ways that never run at the same time:
// - Upcoming ones are removed from the queue, so they are never heard. This never changes what is playing.
// - One that is already playing is skipped with a single jump to the next allowed track.
export class Skipping {
  static session = createSession(null);
  static previousTrack = null;
  // The last track that was playing although it's blocked.
  static handledTrack = null;
  // The blocked track on which Basify paused, because nothing else can be played.
  static stoppedTrack = null;
  static isSkipping = false;
  static cancelClean = null;
  static cleaning = null;

  static start() {
    NowPlaying.judged.on(Skipping.check);
    NowPlaying.started.on(Skipping.trackStarted);
    SpotifyQueue.start();
    SpotifyQueue.changed.on(Skipping.clean);
    // Spotify builds a new queue after a play command, and nothing was skipped on the way to the chosen track.
    SpotifyQueue.playStarted.on(() => {
      Skipping.session = createSession(null);
    });
    ArtistStore.changed.on(Skipping.clean);
    DistributorList.changed.on(Skipping.reset);
    Settings.changed.on((_, changedKeys) => {
      if ([...changedKeys].some((key) => key.startsWith("skip"))) Skipping.reset();
    });
    // Playback can move to this computer from another device without any event.
    setInterval(Skipping.checkAgain, DEVICE_CHECK_MS);
    if (NowPlaying.track) Skipping.trackStarted(NowPlaying.track);
    if (NowPlaying.verdict) Skipping.check(NowPlaying.verdict);
  }

  static reset() {
    Skipping.session = createSession(SpotifyPlayer.getContextUri());
    Skipping.handledTrack = null;
    Skipping.stoppedTrack = null;
    Skipping.clean();
    if (NowPlaying.verdict) Skipping.check(NowPlaying.verdict);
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
    if (previous) Skipping.showPassed(previous, track);

    const contextUri = SpotifyPlayer.getContextUri();
    if (contextUri !== Skipping.session.contextUri) Skipping.session = createSession(contextUri);
    Skipping.clean();
  }

  // Only when playback went from one track to the one after it. After any other change nothing was skipped.
  static showPassed(previous, track) {
    const { passedAfter, nextAfter } = Skipping.session;
    const passed = passedAfter.get(keyOf(previous));
    if (!passed || nextAfter.get(keyOf(previous)) !== track.uri) return;
    passedAfter.delete(keyOf(previous));
    passed.filter((verdict) => verdict.shouldSkip()).forEach(Popups.showSkip);
  }

  // Runs whenever something new is known about the playing track.
  static check(verdict) {
    const { track } = verdict;
    if (!verdict.shouldSkip()) {
      if (verdict.complete) Skipping.session.hasAllowed = true;
      return;
    }
    if (Skipping.isSkipping || !SpotifyPlayer.isCurrentTrack(track.uri) || !SpotifyPlayer.isPlayingHere()) return;
    if (Skipping.handledTrack !== track) {
      Skipping.handledTrack = track;
      Popups.showSkip(verdict);
    } else if (Skipping.stoppedTrack === track) {
      Skipping.stop(track);
      return;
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
      Skipping.rememberPassed(track, target);
      const left = Skipping.waitUntilLeft(track);
      await SpotifyQueue.jumpTo(target);
      await left;
      if (isSearching) SpotifyPlayer.resume();
    } catch (error) {
      console.error("[Basify] The track could not be skipped:", error);
    } finally {
      Skipping.isSkipping = false;
      Skipping.clean();
      // The next track may be blocked as well.
      if (Skipping.stoppedTrack !== track) Skipping.checkAgain();
    }
  }

  // Recommendations don't replace an artist or playlist in which everything is blocked.
  static canPlay(track) {
    if (track.isAutoplay && !Skipping.session.hasAllowed) return false;
    return !TrackAnalyzer.peek(track).shouldSkip();
  }

  static findAllowed(track) {
    return SpotifyQueue.getUpcoming(track).find(Skipping.canPlay) || null;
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
      if (!upcoming.length || upcoming[0].isAutoplay || Skipping.isRepeating(upcoming)) return null;
      if (!(await Skipping.removeBlocked(track, upcoming))) return null;
    }
    return null;
  }

  // Everything that comes next was removed before and has come back.
  static isRepeating(upcoming) {
    return upcoming.every((track) => Skipping.session.removed.has(keyOf(track)));
  }

  static isStillPlaying(track) {
    return NowPlaying.track === track;
  }

  static waitUntilLeft(track) {
    return new Promise((resolve) => {
      const finish = () => {
        cancelTimer();
        stopListening();
        resolve();
      };
      const cancelTimer = runAfter(SKIP_TIMEOUT_MS, finish);
      const stopListening = NowPlaying.started.on(() => {
        if (NowPlaying.track !== track) finish();
      });
    });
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
        .catch((error) => console.error("[Basify] The play queue could not be checked:", error))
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
    if (session.isShuffled !== SpotifyPlayer.isShuffled()) {
      session.isShuffled = !session.isShuffled;
      session.passedAfter.clear();
    }
    session.nextAfter.set(keyOf(current), upcoming[0].uri);
    const verdicts = upcoming.map((track) => TrackAnalyzer.peek(track));
    Skipping.loadUnknown(session, verdicts);
    if (verdicts.some((verdict) => verdict.complete && !verdict.track.isAutoplay && !verdict.shouldSkip())) {
      session.hasAllowed = true;
    }
    if (!SpotifyQueue.isComplete(upcoming)) {
      runAfter(PREVIEW_TIMEOUT_MS, Skipping.clean);
      return;
    }
    let count = Skipping.countRemovable(verdicts);
    // When nothing allowed is left, everything can go, unless it only comes back.
    if (!count && !Skipping.isRepeating(upcoming)) count = upcoming.length;
    await Skipping.removeBlocked(current, upcoming.slice(0, count));
  }

  // After a change Spotify only keeps the start of the queue and fills it up again after the last kept track. Blocked
  // tracks after that one would come back, so they are removed later, when playback gets closer to them.
  static countRemovable(verdicts) {
    let kept = 0;
    let count = 0;
    for (let i = 0; i < verdicts.length && kept < KEPT_TRACKS; i++) {
      if (verdicts[i].shouldSkip()) continue;
      kept += 1;
      count = i + 1;
    }
    return count;
  }

  static async removeBlocked(current, upcoming) {
    const { session } = Skipping;
    const blocked = upcoming.filter((track) => TrackAnalyzer.peek(track).shouldSkip());
    if (!blocked.length) return false;
    for (const { imageUrl } of blocked) getCoverColor(imageUrl);
    if (!(await SpotifyQueue.remove(blocked, current))) return false;
    for (const track of blocked) session.removed.add(keyOf(track));
    Skipping.rememberRemoved(session, current, upcoming, new Set(blocked));
    return true;
  }

  static loadUnknown(session, verdicts) {
    const unknown = verdicts
      .filter(({ complete, track }) => !complete && !session.requested.has(track.uri))
      .map(({ track }) => track);
    if (!unknown.length) return;
    for (const { uri } of unknown) session.requested.add(uri);
    const onProgress = () => {
      // The answer about the playing track can arrive with the answers about the next ones.
      if (NowPlaying.verdict && !NowPlaying.verdict.complete) NowPlaying.judge();
      Skipping.clean();
    };
    const load = (tracks, priority) => tracks.length && TrackAnalyzer.load(tracks, { priority, onProgress });
    load(unknown.slice(0, URGENT_TRACKS), Priority.playing);
    load(unknown.slice(URGENT_TRACKS), Priority.visible);
  }

  static rememberRemoved(session, current, upcoming, blocked) {
    let before = keyOf(current);
    for (const track of upcoming) {
      const key = keyOf(track);
      if (blocked.has(track)) {
        // Tracks that were removed after this one now follow the track before it.
        Skipping.addPassed(session, before, [TrackAnalyzer.peek(track), ...(session.passedAfter.get(key) || [])]);
        session.passedAfter.delete(key);
        continue;
      }
      session.nextAfter.set(before, track.uri);
      before = key;
    }
  }

  // A jump from a blocked track passes the blocked tracks between it and the allowed one.
  static rememberPassed(track, target) {
    const { session } = Skipping;
    const upcoming = SpotifyQueue.getUpcoming(track);
    const passed = upcoming.slice(
      0,
      upcoming.findIndex((candidate) => keyOf(candidate) === keyOf(target)),
    );
    Skipping.addPassed(
      session,
      keyOf(track),
      passed.map((candidate) => TrackAnalyzer.peek(candidate)),
    );
    session.nextAfter.set(keyOf(track), target.uri);
  }

  // Every track is counted once, even if Spotify put it back into the queue.
  static addPassed(session, key, verdicts) {
    const passed = new Map((session.passedAfter.get(key) || []).map((verdict) => [keyOf(verdict.track), verdict]));
    for (const verdict of verdicts) passed.set(keyOf(verdict.track), verdict);
    if (passed.size) session.passedAfter.set(key, [...passed.values()]);
  }
}
