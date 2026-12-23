import { Emitter } from "../utils/emitter.js";
import { getSpotifyLanguage } from "../locales/language.js";

const SETTINGS_KEY = "Basify:settings";
const LEGACY_KEYS = ["Basify:data"];
const SETTINGS_VERSION = 3;

export const STORAGE_LIMITS_MB = [25, 50, 100, 250];
export const POPUP_MODES = ["optimised", "singular", "combined"];
// Names saved by earlier versions.
const OLD_POPUP_MODES = { grouped: "optimised", stack: "singular", summary: "combined" };
export const MAX_VISIBLE_POPUPS = 10;

function createDefaults() {
  return {
    enabled: true,
    locale: getSpotifyLanguage(),
    skipEnabled: true,
    skipBlockedArtists: true,
    skipWarningArtists: false,
    skipUnknownArtists: false,
    popupEnabled: true,
    popupMode: "optimised",
    popupDurationMs: 3500,
    visibleToastLimit: 10,
    emojiFlags: true,
    formatNowPlayingBar: true,
    formatNowPlayingArtistName: true,
    showNowPlayingArtistStatusShape: true,
    showNowPlayingArtistFlags: true,
    showSidebarGlow: true,
    showPlaylistRating: true,
    storageLimitMb: 50,
  };
}

function clampInteger(value, min, max, fallback) {
  const number = Math.round(Number(value));
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
}

// Keeps only known settings with valid values. Everything else falls back to its default.
function sanitize(candidate) {
  const defaults = createDefaults();
  const settings = { ...defaults };
  for (const key of Object.keys(defaults)) {
    if (typeof candidate?.[key] === typeof defaults[key]) settings[key] = candidate[key];
  }
  if (!["en", "uk"].includes(settings.locale)) settings.locale = defaults.locale;
  settings.popupMode = OLD_POPUP_MODES[settings.popupMode] || settings.popupMode;
  if (!POPUP_MODES.includes(settings.popupMode)) settings.popupMode = defaults.popupMode;
  if (!STORAGE_LIMITS_MB.includes(settings.storageLimitMb)) settings.storageLimitMb = defaults.storageLimitMb;
  settings.popupDurationMs = clampInteger(settings.popupDurationMs, 1000, 60000, defaults.popupDurationMs);
  settings.visibleToastLimit = clampInteger(settings.visibleToastLimit, 1, MAX_VISIBLE_POPUPS, MAX_VISIBLE_POPUPS);
  return settings;
}

export class Settings {
  static changed = new Emitter();
  static current = null;
  static updateNotice = false;

  static get() {
    if (!Settings.current) Settings.load();
    return Settings.current;
  }

  // Data from an older version is reduced to its settings and then deleted, so nothing unused stays behind.
  static load() {
    const storage = Spicetify.LocalStorage;
    const saved = Settings.parse(storage.get(SETTINGS_KEY));
    const legacyKeys = LEGACY_KEYS.filter((key) => storage.get(key) != null);
    const outdated = storage.get(SETTINGS_KEY) != null && saved?.version !== SETTINGS_VERSION;

    let source = saved?.settings;
    if (!source && legacyKeys.length) source = Settings.parse(storage.get(legacyKeys[0]))?.settings;

    Settings.current = sanitize(source);
    Settings.updateNotice = Boolean(saved?.updateNotice || legacyKeys.length || outdated);
    if (!saved || legacyKeys.length || outdated) Settings.save();

    for (const key of legacyKeys) {
      storage.remove(key);
      if (storage.get(key) != null)
        console.warn(`[Basify] Could not delete old data "${key}", trying again next time.`);
    }
    // Old data can fill the whole storage, so the first save may only succeed after it is gone.
    if (legacyKeys.length) Settings.save();
  }

  static parse(rawValue) {
    if (!rawValue) return null;
    try {
      return JSON.parse(rawValue);
    } catch {
      console.warn("[Basify] Saved settings could not be read, using defaults.");
      return null;
    }
  }

  static save() {
    try {
      Spicetify.LocalStorage.set(
        SETTINGS_KEY,
        JSON.stringify({
          version: SETTINGS_VERSION,
          updateNotice: Settings.updateNotice,
          settings: Settings.current,
        }),
      );
    } catch (error) {
      console.error("[Basify] Settings could not be saved:", error);
    }
  }

  static update(changes) {
    const previous = Settings.get();
    Settings.current = sanitize({ ...previous, ...changes });
    Settings.save();
    const changedKeys = new Set(Object.keys(Settings.current).filter((key) => previous[key] !== Settings.current[key]));
    if (changedKeys.size) Settings.changed.emit(Settings.current, changedKeys);
    return Settings.current;
  }

  static reset() {
    const { enabled, locale } = Settings.get();
    return Settings.update({ ...createDefaults(), enabled, locale });
  }

  static requestUpdateNotice() {
    Settings.get();
    Settings.updateNotice = true;
    Settings.save();
  }

  static dismissUpdateNotice() {
    Settings.updateNotice = false;
    Settings.save();
  }
}
