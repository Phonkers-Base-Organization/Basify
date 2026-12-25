import { TrackAnalyzer } from "../services/analyzer.js";
import { ArtistStore } from "../services/artists.js";
import { DistributorList } from "../services/distributors.js";
import { Priority } from "../services/phonkersbase.js";
import { Settings } from "../services/settings.js";
import { getLinkId, getNowPlayingArtistLinks } from "../spotify/dom.js";
import { DomWatcher } from "../spotify/domWatcher.js";
import { SpotifyPlayer } from "../spotify/player.js";
import { ArtistNameRenderer } from "../ui/ArtistName.js";
import { NowPlayingBarTheme } from "../ui/NowPlayingBarTheme.js";
import { SidebarGlow } from "../ui/SidebarGlow.js";
import { Emitter } from "../utils/emitter.js";

// Follows the playing track. Deciding about it never waits for anything on the page.
export class NowPlaying {
  static started = new Emitter();
  static judged = new Emitter();
  static track = null;
  static verdict = null;
  static renderVersion = 0;

  static start() {
    Spicetify.Player.addEventListener("songchange", NowPlaying.update);
    Spicetify.Player.addEventListener("onplaypause", NowPlaying.resume);
    ArtistStore.changed.on((ids) => {
      if (NowPlaying.track?.artists.some(({ id }) => ids.has(id))) NowPlaying.judge();
    });
    DistributorList.changed.on(NowPlaying.judge);
    Settings.changed.on(NowPlaying.judge);
    DomWatcher.add(NowPlaying.render);
    NowPlaying.update();
  }

  static async update() {
    const track = SpotifyPlayer.getCurrentTrack();
    // Spotify sometimes reports the same playback twice.
    const isReported = track?.playbackId && NowPlaying.track?.playbackId === track.playbackId;
    if (isReported && NowPlaying.track.uri === track.uri) {
      NowPlaying.judge();
      return;
    }
    NowPlaying.track = track;
    if (track) NowPlaying.started.emit(track);
    NowPlaying.judge();
    if (!track) return;
    await TrackAnalyzer.load([track], {
      priority: Priority.playing,
      onProgress: () => {
        if (NowPlaying.track === track) NowPlaying.judge();
      },
    });
  }

  // Play and pause events can arrive before the event about a new track.
  static resume() {
    if (NowPlaying.track && SpotifyPlayer.isCurrentTrack(NowPlaying.track.uri)) NowPlaying.judge();
    else NowPlaying.update();
  }

  static judge() {
    const { track } = NowPlaying;
    NowPlaying.verdict = track ? TrackAnalyzer.peek(track) : null;
    NowPlaying.renderVersion += 1;
    NowPlaying.render();
    if (NowPlaying.verdict && SpotifyPlayer.isCurrentTrack(track.uri)) NowPlaying.judged.emit(NowPlaying.verdict);
  }

  static render() {
    const { verdict } = NowPlaying;
    const settings = Settings.get();
    // A red background appears as soon as one reason is known. Other colours wait until everything is known.
    const theme = verdict?.getTheme();
    const isCertain = verdict?.complete || theme === "blocked";
    NowPlayingBarTheme.apply(settings.formatNowPlayingBar && isCertain ? theme : null);
    SidebarGlow.apply(settings.showSidebarGlow && isCertain ? theme : null);
    NowPlaying.renderNames();
  }

  static renderNames() {
    const version = String(NowPlaying.renderVersion);
    for (const link of getNowPlayingArtistLinks()) {
      const id = getLinkId(link);
      if (link.dataset.basifyArtist === id && link.dataset.basifyVersion === version) continue;
      const artist = NowPlaying.verdict?.artists.find((candidate) => candidate.id === id);
      if (artist) {
        ArtistNameRenderer.decorate(link, artist, { withFlags: true });
        link.dataset.basifyVersion = version;
      } else if (link.dataset.basifyArtist) {
        ArtistNameRenderer.reset(link);
      }
    }
  }
}
