export const DEFAULT_LANGUAGE = "en";

export function normalizeLanguage(locale) {
  const languageCode = String(locale || "")
    .split("-")[0]
    .toLowerCase();
  return languageCode === "uk" || languageCode === "ru" ? "uk" : DEFAULT_LANGUAGE;
}

export function getSpotifyLanguage() {
  try {
    return normalizeLanguage(Spicetify.Locale.getLocale());
  } catch {
    return DEFAULT_LANGUAGE;
  }
}
