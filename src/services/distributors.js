import { Diagnostics } from "../spotify/diagnostics.js";
import { Emitter } from "../utils/emitter.js";
import { Database } from "./database.js";
import { PhonkersbaseApi, Priority } from "./phonkersbase.js";

const META_ID = "distributors";
const PART = "Distributor list";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const RETRY_MS = 60 * 1000;

const BLOCKED_COUNTRIES = ["RU", "BY"];

// The API describes its recommendations only with these Ukrainian phrases. This is the only place that depends on
// them. Replace it once the API has a value that does not depend on the language.
const RECOMMENDATIONS = {
  "Не використовуй": "blocked",
  "Не слухай це": "blocked",
  "Будь обережний": "allowed",
  "Можеш використовувати": "allowed",
  "Можеш слухати": "allowed",
};

// Cyrillic letters that look like Latin ones. Labels mix them, for example "А+" and "A+".
const LOOKALIKES = {
  а: "a",
  в: "b",
  е: "e",
  к: "k",
  м: "m",
  н: "h",
  о: "o",
  р: "p",
  с: "c",
  т: "t",
  у: "y",
  х: "x",
  і: "i",
};
const WORD_CHARACTER = /[\p{L}\p{N}]/u;
const SHORT_NAME_LENGTH = 2;
// Text allowed before a very short name: nothing, a copyright mark and year, or anything ending with a separator.
const SHORT_NAME_PREFIX = /^(?:(?:\([cp]\)|[©℗])?\s*(?:\d{4}\s+)?|.*[/|,;:•·()[\]–—-]\s*)$/u;

function normalize(text) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[авекмнорстухі]/g, (letter) => LOOKALIKES[letter])
    .replace(/[’‘`]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

// "Форманта (Formanta)" and "LIFESTYLE / LIFESTYLE LABEL" are two names each.
function splitNames(name) {
  return [
    ...new Set(
      name
        .split(/\s\/\s|[()]/)
        .map((part) => normalize(part))
        .filter(Boolean),
    ),
  ];
}

// True when the text contains the complete name as separate words.
function containsName(text, name) {
  let index = text.indexOf(name);
  while (index !== -1) {
    const before = text.slice(0, index);
    const after = text[index + name.length] || "";
    const isSeparate = !WORD_CHARACTER.test(before.at(-1) || "") && !WORD_CHARACTER.test(after);
    if (isSeparate && (name.length > SHORT_NAME_LENGTH || SHORT_NAME_PREFIX.test(before))) return true;
    index = text.indexOf(name, index + 1);
  }
  return false;
}

export class DistributorList {
  static changed = new Emitter();
  static blocked = null;
  static loadedAt = 0;
  static matches = new Map();
  static timer = null;

  static async start() {
    Database.cleared.on(() => DistributorList.refresh());
    const saved = await Database.getMeta(META_ID);
    if (saved?.blocked) DistributorList.use(saved.blocked, saved.loadedAt);
    DistributorList.refreshWhenOld();
  }

  static refreshWhenOld() {
    clearTimeout(DistributorList.timer);
    const waitMs = DistributorList.loadedAt + MAX_AGE_MS - Date.now();
    if (waitMs > 0) DistributorList.timer = setTimeout(DistributorList.refreshWhenOld, waitMs);
    else DistributorList.refresh();
  }

  static async refresh() {
    clearTimeout(DistributorList.timer);
    try {
      const organisations = await DistributorList.download();
      const blocked = organisations
        .filter(DistributorList.isBlocked)
        .map((organisation) => ({ name: organisation.name, spellings: splitNames(organisation.name) }));
      if (!blocked.length) throw new Error("PhonkersBase returned no blocked distributors");
      const loadedAt = Date.now();
      DistributorList.use(blocked, loadedAt);
      Database.putMeta({ id: META_ID, blocked, loadedAt });
      DistributorList.reportUnknownRecommendations(organisations);
      DistributorList.refreshWhenOld();
    } catch (error) {
      Diagnostics.fail(PART, error);
      DistributorList.timer = setTimeout(DistributorList.refresh, RETRY_MS);
    }
  }

  static async download() {
    const organisations = [];
    let total;
    do {
      const { items, info } = await PhonkersbaseApi.fetchOrganisations(organisations.length, Priority.playing).promise;
      organisations.push(...items);
      total = info?.total || 0;
      if (!items.length) break;
    } while (organisations.length < total);
    return organisations;
  }

  // The country decides first, then the recommendation.
  static isBlocked(organisation) {
    const countries = (organisation.countries || []).map((country) => country.code);
    if (countries.some((code) => BLOCKED_COUNTRIES.includes(code))) return true;
    return RECOMMENDATIONS[organisation.recommendation] === "blocked";
  }

  static reportUnknownRecommendations(organisations) {
    const unknown = organisations.find(({ recommendation }) => !Object.hasOwn(RECOMMENDATIONS, recommendation));
    if (unknown)
      Diagnostics.fail(PART, `Unknown recommendation "${unknown.recommendation}", only countries are checked`);
    else Diagnostics.ok(PART);
  }

  static use(blocked, loadedAt) {
    DistributorList.blocked = blocked;
    DistributorList.loadedAt = loadedAt;
    DistributorList.matches.clear();
    DistributorList.changed.emit();
  }

  // Names of the blocked distributors in an album's texts, or null while the list is not loaded.
  static match(texts) {
    if (!DistributorList.blocked) return null;
    const key = texts.join("\n");
    let names = DistributorList.matches.get(key);
    if (!names) {
      const normalizedTexts = texts.map(normalize);
      const found = DistributorList.blocked.filter(({ spellings }) =>
        spellings.some((spelling) => normalizedTexts.some((text) => containsName(text, spelling))),
      );
      names = [...new Map(found.map(({ name }) => [normalize(name), name])).values()];
      DistributorList.matches.set(key, names);
    }
    return names;
  }
}
