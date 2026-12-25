export const LOCALES = ["en", "uk"];
export const DEFAULT_LOCALE = "en";

function normalizeLanguage(locale) {
  const languageCode = String(locale || "")
    .split("-")[0]
    .toLowerCase();
  return languageCode === "uk" || languageCode === "ru" ? "uk" : DEFAULT_LOCALE;
}

export function getSpotifyLanguage() {
  try {
    return normalizeLanguage(Spicetify.Locale.getLocale());
  } catch {
    return DEFAULT_LOCALE;
  }
}
