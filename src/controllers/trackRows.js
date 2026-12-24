import { Colors, fade } from "../constants/theme.js";
import { t } from "../locales/index.js";
import { TrackAnalyzer } from "../services/analyzer.js";
import { ArtistStore } from "../services/artists.js";
import { DistributorList } from "../services/distributors.js";
import { Priority } from "../services/phonkersbase.js";
import { Settings } from "../services/settings.js";
import { Diagnostics } from "../spotify/diagnostics.js";
import { getLinkId, getRowTrackUri, getTrackRows, Selectors } from "../spotify/dom.js";
import { DomWatcher } from "../spotify/domWatcher.js";
import { fetchTracks } from "../spotify/metadata.js";
import { isUri } from "../spotify/uri.js";
import { ArtistNameRenderer, describeArtist, EXTRAS_CLASS } from "../ui/ArtistName.js";
import { createElement, defineStyles } from "../ui/styles.js";

const PART = "Track rows";
const RETRY_MS = 30000;
const MARKS_CLASS = "basify-row-marks";
const BLOCKED_CLASS = "basify-blocked-row";

const injectStyles = defineStyles(
  "track-rows",
  `
  .${BLOCKED_CLASS} { opacity: 0.4; background: ${fade(Colors.redDark, 12)}; transition: opacity 0.2s ease; }
  .${BLOCKED_CLASS}:hover { opacity: 0.8; }
  .${MARKS_CLASS} { display: inline-flex; align-items: center; gap: 4px; margin-left: 6px; vertical-align: middle; }
`,
);

// Marks tracks in playlists, albums, artist pages and other track lists. Tracks are identified only by Spotify ID.
export class TrackRows {
  static tracks = new Map();
  static loading = new Set();
  static failedAt = new Map();
  static version = 0;

  static start() {
    const redraw = () => {
      TrackRows.version += 1;
      DomWatcher.schedule();
    };
    ArtistStore.changed.on(redraw);
    DistributorList.changed.on(redraw);
    Settings.changed.on(redraw);
    DomWatcher.add(TrackRows.scan);
  }

  static scan() {
    const missing = new Set();
    let rowsWithTracks = 0;
    let trackLinks = 0;
    for (const row of getTrackRows()) {
      const uri = getRowTrackUri(row);
      if (row.querySelector(Selectors.rowTitle)) trackLinks += 1;
      if (!isUri(uri, "track")) {
        if (row.dataset.basifyRow) TrackRows.clean(row);
        continue;
      }
      rowsWithTracks += 1;
      const track = TrackRows.tracks.get(uri);
      const verdict = track && TrackAnalyzer.peek(track);
      if (!verdict?.complete && !TrackRows.loading.has(uri) && !TrackRows.hasFailedRecently(uri)) missing.add(uri);
      TrackRows.draw(row, uri, verdict);
    }
    if (rowsWithTracks) Diagnostics.ok(PART);
    else if (trackLinks) Diagnostics.fail(PART, "Spotify's row data has no track IDs");
    if (missing.size) TrackRows.load([...missing]);
  }

  static hasFailedRecently(uri) {
    return Date.now() - (TrackRows.failedAt.get(uri) || 0) < RETRY_MS;
  }

  static async load(uris) {
    uris.forEach((uri) => TrackRows.loading.add(uri));
    try {
      const unknown = uris.filter((uri) => !TrackRows.tracks.has(uri));
      if (unknown.length) {
        for (const [uri, track] of await fetchTracks(unknown)) TrackRows.tracks.set(uri, track);
      }
      const tracks = uris.map((uri) => TrackRows.tracks.get(uri)).filter(Boolean);
      await TrackAnalyzer.load(tracks, { priority: Priority.visible, onProgress: DomWatcher.schedule });
    } finally {
      for (const uri of uris) {
        TrackRows.loading.delete(uri);
        const track = TrackRows.tracks.get(uri);
        if (!track || !TrackAnalyzer.peek(track).complete) TrackRows.failedAt.set(uri, Date.now());
      }
      DomWatcher.schedule();
    }
  }

  static draw(row, uri, verdict) {
    const links = [...row.querySelectorAll(Selectors.artistLink)];
    const signature = [
      TrackRows.version,
      uri,
      verdict?.artists.length ?? "-",
      verdict?.distributors.length ?? "-",
      ...links.map(getLinkId),
      Boolean(row.querySelector(Selectors.albumLink)),
    ].join("|");
    // Marks can disappear when Spotify redraws a row, so their number is checked too.
    const marks = row.querySelectorAll(`.${MARKS_CLASS}, .${EXTRAS_CLASS}`).length;
    if (row.dataset.basifyRow === signature && Number(row.dataset.basifyMarks) === marks) return;

    TrackRows.clean(row);
    injectStyles();
    if (verdict) {
      TrackRows.drawArtists(row, links, verdict);
      TrackRows.drawDistributor(row, verdict);
      row.classList.toggle(BLOCKED_CLASS, verdict.shouldSkip());
    }
    row.dataset.basifyRow = signature;
    row.dataset.basifyMarks = row.querySelectorAll(`.${MARKS_CLASS}, .${EXTRAS_CLASS}`).length;
  }

  static drawArtists(row, links, verdict) {
    const shown = new Set();
    for (const link of links) {
      const artist = verdict.artists.find(({ id }) => id === getLinkId(link));
      if (!artist) continue;
      ArtistNameRenderer.decorate(link, artist);
      shown.add(artist.id);
    }
    // Popular tracks on artist pages don't show artists, so their shapes go next to the title.
    const hidden = verdict.artists.filter(({ id }) => !shown.has(id));
    if (!hidden.length || !Settings.get().showNowPlayingArtistStatusShape) return;
    const title = row.querySelector(Selectors.rowTitle);
    if (!title) return;
    const marks = createElement("span", MARKS_CLASS);
    for (const artist of hidden) {
      marks.appendChild(ArtistNameRenderer.createShape(artist.getDominantLabel(), () => describeArtist(artist)));
    }
    title.appendChild(marks);
  }

  static drawDistributor(row, verdict) {
    if (!verdict.distributors.length || !Settings.get().showNowPlayingArtistStatusShape) return;
    const target = row.querySelector(Selectors.albumLink);
    const visibleAlbum = target?.getClientRects().length ? target : row.querySelector(Selectors.rowTitle);
    if (!visibleAlbum) return;
    const marks = createElement("span", MARKS_CLASS);
    marks.appendChild(
      ArtistNameRenderer.createShape(
        "blockedDistributor",
        () => `${t("trust.blockedDistributor")}: ${verdict.distributors.join(", ")}`,
      ),
    );
    if (visibleAlbum === target) target.after(marks);
    else visibleAlbum.appendChild(marks);
  }

  static clean(row) {
    row.classList.remove(BLOCKED_CLASS);
    row.querySelectorAll(`.${MARKS_CLASS}`).forEach((element) => element.remove());
    row.querySelectorAll("[data-basify-artist]").forEach(ArtistNameRenderer.reset);
    row.querySelectorAll(`.${EXTRAS_CLASS}`).forEach((element) => element.remove());
    delete row.dataset.basifyRow;
    delete row.dataset.basifyMarks;
  }
}
