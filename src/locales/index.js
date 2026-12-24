import { Settings } from "../services/settings.js";
import { en } from "./en.js";
import { DEFAULT_LOCALE } from "./language.js";
import { uk } from "./uk.js";

const DICTIONARIES = { en, uk };

const COUNTRY_NAMES = {
  ru: { en: "russia", uk: "росія" },
  by: { en: "belarus", uk: "білорусь" },
  // Parts of the United Kingdom are not countries for the browser's own list of names.
  "gb-eng": { en: "England", uk: "Англія" },
  "gb-nir": { en: "Northern Ireland", uk: "Північна Ірландія" },
  "gb-sct": { en: "Scotland", uk: "Шотландія" },
  "gb-wls": { en: "Wales", uk: "Уельс" },
};
const regionNames = new Map();

function lookUp(dictionary, key) {
  return key.split(".").reduce((value, part) => value?.[part], dictionary);
}

export function getLocale() {
  return Settings.get().locale;
}

// Text for a key, with placeholders such as {total} replaced by the given values.
export function t(key, values = {}) {
  const text = lookUp(DICTIONARIES[getLocale()], key) ?? lookUp(DICTIONARIES[DEFAULT_LOCALE], key) ?? key;
  return text.replace(/\{(\w+)\}/g, (placeholder, name) => values[name] ?? placeholder);
}

// Names of the parts in Diagnostics are English in the code and in the log.
export function getPartName(part) {
  return DICTIONARIES[getLocale()].parts?.[part] ?? part;
}

export function getCountryName(countryCode) {
  const locale = getLocale();
  const customName = COUNTRY_NAMES[countryCode]?.[locale];
  if (customName) return customName;
  try {
    if (!regionNames.has(locale)) regionNames.set(locale, new Intl.DisplayNames([locale], { type: "region" }));
    return regionNames.get(locale).of(countryCode.toUpperCase());
  } catch {
    return countryCode.toUpperCase();
  }
}
