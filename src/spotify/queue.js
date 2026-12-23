import { Emitter } from "../utils/emitter.js";
import { runAfter, withTimeout } from "../utils/async.js";
import { Diagnostics } from "./diagnostics.js";
import { SpotifyPlayer, toTrack } from "./player.js";

const REMOVE_PART = "Removing tracks from the play queue";
const PLAY_PART = "Checking play commands";
const TIMEOUT_MS = 5000;
const REPORT_TIMEOUT_MS = 1000;
// At first Spotify only reports a preview of this many tracks. The whole queue follows up to a few seconds later.
const PREVIEW_SIZE = 3;
export const PREVIEW_TIMEOUT_MS = 3000;

const toReference = ({ uri, uid }) => ({ uri, uid });
const isSame = (track, other) => track.uri === other.uri && (track.uid || null) === (other.uid || null);

// The tracks Spotify will play next. Changing them never changes a playlist.
export class SpotifyQueue {
  static changed = new Emitter();
  static playStarted = new Emitter();
  static changedAt = 0;

  static start() {
    Spicetify.Platform.PlayerAPI.getEvents().addListener("queue_update", () => {
      SpotifyQueue.changedAt = Date.now();
      SpotifyQueue.changed.emit();
    });
  }

  // The queue of a track that has just started arrives a moment later.
  static expectChange() {
    SpotifyQueue.changedAt = Date.now();
  }

  // The tracks after `current`. Empty while Spotify still reports the queue of another track.
  static getUpcoming(current) {
    const { current: first, queued = [], nextUp = [] } = Spicetify.Platform.PlayerAPI.getQueue() || {};
    if (first?.uri !== current.uri) return [];
    return [...queued, ...nextUp].filter((item) => item?.uri?.startsWith("spotify:track:")).map(toTrack);
  }

  // Removing tracks from the preview would lose everything between it and the end of the whole queue. A queue that is
  // really this short doesn't change anymore.
  static isComplete(upcoming) {
    return upcoming.length > PREVIEW_SIZE || Date.now() - SpotifyQueue.changedAt >= PREVIEW_TIMEOUT_MS;
  }

  // Only call this with a complete queue. Returns false when Spotify refuses, for example while another device is playing.
  static async remove(tracks, current) {
    try {
      await withTimeout(SpotifyQueue.requestRemoval(tracks.map(toReference)), TIMEOUT_MS, "Removal");
      Diagnostics.ok(REMOVE_PART);
    } catch (error) {
      Diagnostics.fail(REMOVE_PART, error);
      return false;
    }
    // Until Spotify reports the change, the removed tracks would look like new ones.
    const deadline = Date.now() + REPORT_TIMEOUT_MS;
    const isReported = () =>
      !SpotifyQueue.getUpcoming(current).some((track) => tracks.some((removed) => isSame(track, removed)));
    while (!isReported() && Date.now() < deadline) await SpotifyQueue.waitForChange(deadline - Date.now());
    return true;
  }

  // Spotify's public function also skips when one of the tracks has just started. Together with a skip from Basify that
  // would skip two tracks, so the function behind it is used, which only changes the queue.
  static requestRemoval(references) {
    const api = Spicetify.Platform.PlayerAPI;
    if (api._queue?.removeFromPlaybackQueue) return api._queue.removeFromPlaybackQueue(references);
    return api.removeFromPlayback(references.filter(({ uri }) => !SpotifyPlayer.isCurrentTrack(uri)));
  }

  static waitForChange(timeoutMs) {
    return new Promise((resolve) => {
      const finish = () => {
        cancelTimer();
        stopListening();
        resolve();
      };
      const cancelTimer = runAfter(timeoutMs, finish);
      const stopListening = SpotifyQueue.changed.on(finish);
    });
  }

  static jumpTo(track) {
    return Spicetify.Platform.PlayerAPI.skipToNext(toReference(track));
  }

  // Spotify announces every play and resume command before running it. The command is cancelled when its handler
  // returns true.
  static onPlayCommand({ play, resume }) {
    try {
      Spicetify.Platform.PlayerAPI.getEvents().addListener("action", (event) => {
        const { action, context, options } = event.data || event;
        if (action === "resume" && resume()) event.preventDefault();
        if (action !== "play") return;
        const track = options?.skipTo?.uri || options?.skipTo?.uid ? options.skipTo : null;
        if (play({ contextUri: context?.uri || "", track })) event.preventDefault();
        else SpotifyQueue.playStarted.emit();
      });
      Diagnostics.ok(PLAY_PART);
    } catch (error) {
      Diagnostics.fail(PLAY_PART, error);
    }
  }
}
