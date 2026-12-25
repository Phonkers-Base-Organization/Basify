import { ArtistStore } from "../services/artists.js";
import { Priority } from "../services/phonkersbase.js";
import { Settings } from "../services/settings.js";
import { Diagnostics } from "../spotify/diagnostics.js";
import { getPageHeaderText } from "../spotify/dom.js";
import { DomWatcher } from "../spotify/domWatcher.js";
import { getCurrentPage, onNavigate } from "../spotify/navigation.js";
import { ArtistHeaderRenderer } from "../ui/ArtistHeader.js";

const PART = "Artist page";
const HEADER_TIMEOUT_MS = 8000;

export class ArtistPage {
  static artistId = null;
  static timer = null;

  static start() {
    onNavigate(ArtistPage.open);
    ArtistStore.changed.on(ArtistPage.render);
    Settings.changed.on(ArtistPage.render);
    DomWatcher.add(ArtistPage.render);
    ArtistPage.open(getCurrentPage());
  }

  static async open({ type, id, isMainPage }) {
    const artistId = type === "artist" && isMainPage ? id : null;
    if (artistId === ArtistPage.artistId) return;
    ArtistPage.artistId = artistId;
    clearTimeout(ArtistPage.timer);
    ArtistHeaderRenderer.remove();
    if (!artistId) return;
    ArtistPage.timer = setTimeout(ArtistPage.checkHeader, HEADER_TIMEOUT_MS);
    await ArtistStore.load([artistId], { priority: Priority.visible });
    ArtistPage.render();
  }

  static render() {
    const artist = ArtistPage.artistId && ArtistStore.peek(ArtistPage.artistId);
    const headerText = artist && getPageHeaderText();
    if (!headerText) return;
    const { locale, emojiFlags } = Settings.get();
    ArtistHeaderRenderer.render(headerText, artist, [artist.id, artist.updatedAt, locale, emojiFlags].join("|"));
    Diagnostics.ok(PART);
  }

  static checkHeader() {
    if (!getPageHeaderText()) Diagnostics.fail(PART, "The page header was not found");
  }
}
