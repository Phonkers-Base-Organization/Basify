import { Settings } from "../services/settings.js";
import { SpotifyPlayer } from "../spotify/player.js";
import { SkipToastRenderer } from "../ui/SkipToast.js";
import { NowPlaying } from "./nowPlaying.js";

const DEVICE_CHECK_MS = 2000;

// Skips the playing track as soon as one reason is known. Only acts while this computer is the one playing.
export class Skipping {
  static skippedTrack = null;

  static start() {
    NowPlaying.judged.on(Skipping.check);
    Settings.changed.on(SkipToastRenderer.applySettings);
    // Playback can move to this computer from another device without any event.
    setInterval(() => NowPlaying.verdict && Skipping.check(NowPlaying.verdict), DEVICE_CHECK_MS);
  }

  static check(verdict) {
    if (verdict.track === Skipping.skippedTrack) return;
    if (!verdict.shouldSkip() || !SpotifyPlayer.isCurrentTrack(verdict.track.uri) || !SpotifyPlayer.isPlayingHere())
      return;
    Skipping.skippedTrack = verdict.track;
    SkipToastRenderer.show(verdict);
    SpotifyPlayer.next();
  }
}
