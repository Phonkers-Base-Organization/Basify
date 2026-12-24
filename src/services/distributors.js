import { DAY_MS, MINUTE_MS } from "../constants/time.js";
import { Diagnostics } from "../spotify/diagnostics.js";
import { Emitter } from "../utils/emitter.js";
import { Database } from "./database.js";
import { containsName, normalizeName, splitNames } from "./labelNames.js";
import { PhonkersbaseApi, Priority } from "./phonkersbase.js";

const META_ID = "distributors";
const PART = "Distributor list";
const MAX_AGE_MS = DAY_MS;
const RETRY_MS = MINUTE_MS;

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
    while (true) {
      const { items, info } = await PhonkersbaseApi.fetchOrganisations(organisations.length, Priority.playing).promise;
      organisations.push(...items);
      if (!items.length || organisations.length >= (info?.total || 0)) return organisations;
    }
  }

  // The country decides first, then the recommendation.
  static isBlocked(organisation) {
    const countries = (organisation.countries || []).map((country) => country.code);
    if (countries.some((code) => BLOCKED_COUNTRIES.includes(code))) return true;
    return RECOMMENDATIONS[organisation.recommendation] === "blocked";
  }

  static reportUnknownRecommendations(organisations) {
    const unknown = organisations.find(({ recommendation }) => !Object.hasOwn(RECOMMENDATIONS, recommendation));
    if (!unknown) Diagnostics.ok(PART);
    else Diagnostics.fail(PART, `Unknown recommendation "${unknown.recommendation}", only countries are checked`);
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
    if (!DistributorList.matches.has(key)) DistributorList.matches.set(key, DistributorList.findNames(texts));
    return DistributorList.matches.get(key);
  }

  static findNames(texts) {
    const normalizedTexts = texts.map(normalizeName);
    const isMentioned = (spelling) => normalizedTexts.some((text) => containsName(text, spelling));
    const found = DistributorList.blocked.filter(({ spellings }) => spellings.some(isMentioned));
    // The database can have the same distributor twice.
    return [...new Map(found.map(({ name }) => [normalizeName(name), name])).values()];
  }
}
