import { Emitter } from "../utils/emitter.js";
import { withTimeout } from "../utils/async.js";
import { Diagnostics } from "./diagnostics.js";
import { toTrack } from "./player.js";

const REMOVE_PART = "Removing tracks from the play queue";
const PLAY_PART = "Checking play commands";
const TIMEOUT_MS = 5000;

const toReference = ({ uri, uid }) => ({ uri, uid });

// The tracks Spotify will play next. Changing them never changes a playlist.
export class SpotifyQueue {
  static changed = new Emitter();
  static canRemove = true;

  static start() {
    Spicetify.Platform.PlayerAPI.getEvents().addListener("queue_update", () => SpotifyQueue.changed.emit());
  }

  static getUpcoming() {
    const { queued = [], nextUp = [] } = Spicetify.Platform.PlayerAPI.getQueue() || {};
    return [...queued, ...nextUp].filter((item) => item?.uri?.startsWith("spotify:track:")).map(toTrack);
  }

  // Returns false when Spotify refuses, for example while another device is playing.
  static async remove(tracks) {
    try {
      const request = Spicetify.Platform.PlayerAPI.removeFromPlayback(tracks.map(toReference));
      await withTimeout(request, TIMEOUT_MS, "Removal");
      SpotifyQueue.canRemove = true;
      Diagnostics.ok(REMOVE_PART);
    } catch (error) {
      SpotifyQueue.canRemove = false;
      Diagnostics.fail(REMOVE_PART, error);
    }
    return SpotifyQueue.canRemove;
  }

  static jumpTo(track) {
    return Spicetify.Platform.PlayerAPI.skipTo(toReference(track));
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
      });
      Diagnostics.ok(PLAY_PART);
    } catch (error) {
      Diagnostics.fail(PLAY_PART, error);
    }
  }
}
