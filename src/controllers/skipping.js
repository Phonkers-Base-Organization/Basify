import { TrackAnalyzer } from "../services/analyzer.js";
import { ArtistStore } from "../services/artists.js";
import { DistributorList } from "../services/distributors.js";
import { Priority } from "../services/phonkersbase.js";
import { Settings } from "../services/settings.js";
import { getCoverColor } from "../spotify/coverColor.js";
import { SpotifyPlayer } from "../spotify/player.js";
import { SpotifyQueue } from "../spotify/queue.js";
import { Popups } from "../ui/Popups.js";
import { runAfter, sleep } from "../utils/async.js";
import { NowPlaying } from "./nowPlaying.js";

const DEVICE_CHECK_MS = 2000;
const SEARCH_TIMEOUT_MS = 10000;
const QUEUE_REFILL_MS = 800;
const NO_NEW_TRACKS_MS = 1200;
const URGENT_TRACKS = 5;
// Several events arrive about one track. Skipping it again only makes sense if Spotify ignored the first attempt.
const RETRY_SKIP_MS = 1500;
const PAUSE_CHECK_MS = 300;

const keyOf = (track) => track.uid || track.uri;

// What has happened in the artist, album or playlist that is playing now.
function createSession(contextUri) {
  return {
    contextUri,
    requested: new Set(),
    removed: new Set(),
    gone: new Set(),
    // Removed tracks, by the track that plays after them. Their popups appear when that track starts.
    removedBefore: new Map(),
    removedLast: [],
    lastAllowedKey: null,
    // Right after a new artist or playlist starts, Spotify still reports the previous queue.
    hasQueue: false,
    hasAllowed: false,
    isLooping: false,
    stopped: false,
  };
}

// Skips blocked tracks. Upcoming ones are removed from the queue before they start, so they are never heard. A blocked
// track that is already playing is skipped at once.
export class Skipping {
  static session = createSession(null);
  static handledTrack = null;
  static skippedAt = 0;
  static isSearching = false;
  static cleaning = null;
  static cleanAgain = false;

  static start() {
    NowPlaying.judged.on(Skipping.check);
    NowPlaying.started.on(Skipping.trackStarted);
    SpotifyQueue.start();
    SpotifyQueue.changed.on(() => {
      Skipping.session.hasQueue = true;
      Skipping.clean();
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
    const { removedBefore, removedLast, lastAllowedKey } = Skipping.session;
    Skipping.session = {
      ...createSession(SpotifyPlayer.getContextUri()),
      hasQueue: true,
      removedBefore,
      removedLast,
      lastAllowedKey,
    };
    Skipping.handledTrack = null;
    Skipping.clean();
    if (NowPlaying.verdict) Skipping.check(NowPlaying.verdict);
  }

  static checkAgain() {
    if (NowPlaying.verdict) Skipping.check(NowPlaying.verdict);
  }

  static trackStarted(track) {
    const contextUri = SpotifyPlayer.getContextUri();
    if (contextUri !== Skipping.session.contextUri) Skipping.session = createSession(contextUri);
    const removed = Skipping.session.removedBefore.get(keyOf(track));
    if (removed) {
      Skipping.session.removedBefore.delete(keyOf(track));
      for (const verdict of removed) Popups.showSkip(verdict);
    }
    Skipping.clean();
  }

  // Runs whenever something new is known about the playing track.
  static check(verdict) {
    const { track } = verdict;
    if (!verdict.shouldSkip()) {
      if (verdict.complete && Skipping.handledTrack !== track) {
        Skipping.handledTrack = track;
        Skipping.session.hasAllowed = true;
        Popups.endRun();
      }
      return;
    }
    if (!SpotifyPlayer.isCurrentTrack(track.uri) || !SpotifyPlayer.isPlayingHere() || Skipping.isSearching) return;
    if (Skipping.handledTrack === track && Skipping.session.stopped) {
      Skipping.stop();
      return;
    }
    if (Skipping.handledTrack !== track) {
      Skipping.handledTrack = track;
      Popups.showSkip(verdict);
    } else if (Date.now() - Skipping.skippedAt < RETRY_SKIP_MS) {
      return;
    }
    Skipping.skippedAt = Date.now();
    Skipping.skip(track);
  }

  static async skip(track) {
    const [next] = SpotifyQueue.getUpcoming();
    if (next && Skipping.canPlay(next)) {
      SpotifyPlayer.next();
      return;
    }
    // Nothing allowed comes directly after this track. Playback stays paused while looking further.
    Skipping.isSearching = true;
    try {
      SpotifyPlayer.pause();
      const allowed = await Skipping.findAllowed(track);
      if (!Skipping.isStillPlaying(track)) return;
      if (!allowed) {
        Skipping.stop();
        return;
      }
      if (SpotifyQueue.canRemove) SpotifyPlayer.next();
      else await SpotifyQueue.jumpTo(allowed);
      await sleep(150);
      SpotifyPlayer.resume();
    } finally {
      Skipping.isSearching = false;
    }
  }

  // Recommendations don't replace an artist or playlist in which everything is blocked.
  static canPlay(track) {
    if (track.isAutoplay && !Skipping.session.hasAllowed) return false;
    return !TrackAnalyzer.peek(track).shouldSkip();
  }

  static async findAllowed(track) {
    const deadline = Date.now() + SEARCH_TIMEOUT_MS;
    const seen = new Set();
    let lastNewAt = Date.now();
    while (Date.now() < deadline && Skipping.isStillPlaying(track)) {
      await Skipping.clean();
      const upcoming = SpotifyQueue.getUpcoming();
      const allowed = upcoming.find(Skipping.canPlay);
      if (allowed && (allowed === upcoming[0] || !SpotifyQueue.canRemove)) return allowed;
      if (Skipping.session.isLooping || (upcoming.length && !SpotifyQueue.canRemove)) return null;
      if (upcoming[0]?.isAutoplay) return null;
      const seenBefore = seen.size;
      upcoming.forEach((candidate) => seen.add(candidate.uri));
      if (seen.size > seenBefore) lastNewAt = Date.now();
      else if (Date.now() - lastNewAt > NO_NEW_TRACKS_MS) return null;
      const changed = await Skipping.waitForQueue();
      if (!changed && !SpotifyQueue.getUpcoming().length) return null;
    }
    return null;
  }

  static waitForQueue() {
    return new Promise((resolve) => {
      const finish = (changed) => {
        cancelTimer();
        stopListening();
        resolve(changed);
      };
      const cancelTimer = runAfter(QUEUE_REFILL_MS, () => finish(false));
      const stopListening = SpotifyQueue.changed.on(() => finish(true));
    });
  }

  // Spotify sometimes reports the same track twice, so its ID is compared.
  static isStillPlaying(track) {
    return NowPlaying.track?.uri === track.uri;
  }

  static stop() {
    Skipping.handledTrack = NowPlaying.track;
    Skipping.session.stopped = true;
    SpotifyPlayer.pause();
    Popups.showNothingToPlay();
    // Spotify can ignore a pause that arrives while it is still starting a track.
    runAfter(PAUSE_CHECK_MS, () => {
      if (NowPlaying.track === Skipping.handledTrack && Skipping.session.stopped && SpotifyPlayer.isPlayingHere()) {
        SpotifyPlayer.pause();
      }
    });
  }

  // Removes blocked tracks from the queue. Calls that arrive meanwhile are combined into one more pass.
  static clean() {
    Skipping.cleanAgain = true;
    Skipping.cleaning ??= (async () => {
      while (Skipping.cleanAgain) {
        Skipping.cleanAgain = false;
        await Skipping.cleanOnce();
      }
    })()
      .catch((error) => console.error("[Basify] The play queue could not be checked:", error))
      .finally(() => {
        Skipping.cleaning = null;
      });
    return Skipping.cleaning;
  }

  static async cleanOnce() {
    if (!Settings.get().skipEnabled || !SpotifyPlayer.isThisDevice()) return;
    const { session } = Skipping;
    const verdicts = SpotifyQueue.getUpcoming().map((track) => TrackAnalyzer.peek(track));
    Skipping.loadUnknown(session, verdicts);

    const present = new Set(verdicts.map(({ track }) => keyOf(track)));
    for (const key of session.removed) if (!present.has(key)) session.gone.add(key);

    const blocked = verdicts.filter((verdict) => verdict.shouldSkip());
    if (
      session.hasQueue &&
      verdicts.some((verdict) => verdict.complete && !verdict.track.isAutoplay && !verdict.shouldSkip())
    ) {
      session.hasAllowed = true;
    }
    // Everything that comes next was removed before and has come back, and nothing was ever allowed.
    session.isLooping =
      !session.hasAllowed &&
      blocked.length > 0 &&
      blocked.length === verdicts.length &&
      blocked.every(({ track }) => session.gone.has(keyOf(track)));
    if (!blocked.length || session.isLooping) return;

    for (const { track } of blocked) getCoverColor(track.imageUrl);
    if (!(await SpotifyQueue.remove(blocked.map(({ track }) => track)))) return;
    for (const { track } of blocked) session.removed.add(keyOf(track));
    if (session === Skipping.session) Skipping.rememberRemoved(session, verdicts);
  }

  static loadUnknown(session, verdicts) {
    const unknown = verdicts
      .filter(({ complete, track }) => !complete && !session.requested.has(track.uri))
      .map(({ track }) => track);
    if (!unknown.length) return;
    for (const { uri } of unknown) session.requested.add(uri);
    const load = (tracks, priority) =>
      tracks.length && TrackAnalyzer.load(tracks, { priority, onProgress: Skipping.clean });
    load(unknown.slice(0, URGENT_TRACKS), Priority.playing);
    load(unknown.slice(URGENT_TRACKS), Priority.visible);
  }

  static rememberRemoved(session, verdicts) {
    // Spotify can report the old queue again right after a removal, so a track may already be remembered.
    const isRemovedNow = new Set(verdicts.filter((verdict) => verdict.shouldSkip()).map(({ track }) => keyOf(track)));
    const withoutRepeats = (removed) => removed.filter(({ track }) => !isRemovedNow.has(keyOf(track)));
    for (const [key, removed] of session.removedBefore) session.removedBefore.set(key, withoutRepeats(removed));
    session.removedLast = withoutRepeats(session.removedLast);

    const lastAllowedIndex = verdicts.findIndex(({ track }) => keyOf(track) === session.lastAllowedKey);
    let removed = [];
    verdicts.forEach((verdict, index) => {
      // Tracks removed from the end of the earlier queue belong right after its last allowed track.
      if (index === lastAllowedIndex + 1) removed = [...session.removedLast, ...removed];
      if (verdict.shouldSkip()) {
        removed.push(verdict);
        return;
      }
      const key = keyOf(verdict.track);
      if (removed.length) {
        session.removedBefore.set(key, [...(session.removedBefore.get(key) || []), ...removed]);
        removed = [];
      }
      session.lastAllowedKey = key;
    });
    session.removedLast = removed;
  }
}
