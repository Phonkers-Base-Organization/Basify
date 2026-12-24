import { TrackAnalyzer } from "../services/analyzer.js";
import { SpotifyPlayer } from "../spotify/player.js";

const keyOf = (track) => track.uid || track.uri;

// What has happened in the artist, album or playlist that is playing now. Tracks are remembered by their unique ID.
export class SkipSession {
  requested = new Set();
  removed = new Set();
  // Verdicts of blocked tracks that will not be heard, by the track that plays before them. Their popups appear when
  // playback passes them.
  passedAfter = new Map();
  // Which track follows which one in the queue.
  nextAfter = new Map();
  hasAllowed = false;
  isShuffled = SpotifyPlayer.isShuffled();

  constructor(contextUri) {
    this.contextUri = contextUri;
  }

  // Shuffling changes which blocked tracks lie ahead.
  updateShuffle() {
    if (this.isShuffled === SpotifyPlayer.isShuffled()) return;
    this.isShuffled = !this.isShuffled;
    this.passedAfter.clear();
  }

  setNext(track, next) {
    this.nextAfter.set(keyOf(track), next.uri);
  }

  // The blocked tracks between two tracks. Only when playback went from one to the one after it, because nothing was
  // skipped after any other change.
  takePassed(previous, track) {
    const key = keyOf(previous);
    const passed = this.passedAfter.get(key);
    if (!passed || this.nextAfter.get(key) !== track.uri) return [];
    this.passedAfter.delete(key);
    return passed;
  }

  // Every track is counted once, even if Spotify put it back into the queue.
  addPassed(track, verdicts) {
    const key = keyOf(track);
    const all = [...(this.passedAfter.get(key) || []), ...verdicts];
    if (all.length)
      this.passedAfter.set(key, [...new Map(all.map((verdict) => [keyOf(verdict.track), verdict])).values()]);
  }

  // `upcoming` is the queue after `current` before the blocked tracks were removed from it.
  addRemoved(current, upcoming, blocked) {
    let before = current;
    for (const track of upcoming) {
      if (!blocked.has(track)) {
        this.setNext(before, track);
        before = track;
        continue;
      }
      const key = keyOf(track);
      // Tracks that were removed after this one now follow the track before it.
      this.addPassed(before, [TrackAnalyzer.peek(track), ...(this.passedAfter.get(key) || [])]);
      this.passedAfter.delete(key);
      this.removed.add(key);
    }
  }

  // A jump from a blocked track passes the blocked tracks between it and the allowed one.
  addJump(track, target, upcoming) {
    const passed = upcoming.slice(0, upcoming.indexOf(target));
    this.addPassed(track, passed.map(TrackAnalyzer.peek));
    this.setNext(track, target);
  }

  // Everything that comes next was removed before and has come back.
  isRepeating(upcoming) {
    return upcoming.every((track) => this.removed.has(keyOf(track)));
  }
}
