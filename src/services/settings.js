import { getSpotifyLanguage, LOCALES } from "../locales/language.js";
import { Emitter } from "../utils/emitter.js";
import { Log } from "../utils/log.js";

const SETTINGS_KEY = "Basify:settings";
const LEGACY_KEY = "Basify:data";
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
  if (!LOCALES.includes(settings.locale)) settings.locale = defaults.locale;
  settings.popupMode = OLD_POPUP_MODES[settings.popupMode] || settings.popupMode;
  if (!POPUP_MODES.includes(settings.popupMode)) settings.popupMode = defaults.popupMode;
  if (!STORAGE_LIMITS_MB.includes(settings.storageLimitMb)) settings.storageLimitMb = defaults.storageLimitMb;
  settings.popupDurationMs = clampInteger(settings.popupDurationMs, 1000, 60000, defaults.popupDurationMs);
  settings.visibleToastLimit = clampInteger(settings.visibleToastLimit, 1, MAX_VISIBLE_POPUPS, MAX_VISIBLE_POPUPS);
  return settings;
}

function parse(savedValue) {
  if (!savedValue) return null;
  try {
    return JSON.parse(savedValue);
  } catch {
    Log.warn("Saved settings could not be read, using defaults.");
    return null;
  }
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
    const savedValue = storage.get(SETTINGS_KEY);
    const legacyValue = storage.get(LEGACY_KEY);
    const saved = parse(savedValue);
    const hasLegacyData = legacyValue != null;
    const isOutdated = savedValue != null && saved?.version !== SETTINGS_VERSION;

    Settings.current = sanitize(saved?.settings ?? parse(legacyValue)?.settings);
    Settings.updateNotice = Boolean(saved?.updateNotice) || hasLegacyData || isOutdated;
    if (!saved || hasLegacyData || isOutdated) Settings.save();
    if (!hasLegacyData) return;

    storage.remove(LEGACY_KEY);
    if (storage.get(LEGACY_KEY) != null) Log.warn("Could not delete old data, trying again next time.");
    // Old data can fill the whole storage, so the first save may only succeed after it is gone.
    Settings.save();
  }

  // Calls the listener after a change of this setting.
  static onChange(key, listener) {
    return Settings.changed.on((settings, changedKeys) => {
      if (changedKeys.has(key)) listener(settings[key]);
    });
  }

  static save() {
    const data = { version: SETTINGS_VERSION, updateNotice: Settings.updateNotice, settings: Settings.current };
    try {
      Spicetify.LocalStorage.set(SETTINGS_KEY, JSON.stringify(data));
    } catch (error) {
      Log.error("Settings could not be saved:", error);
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
