import { Country } from "./Country.js";

const LABEL_PRIORITY = ["blocked", "warning", "unknown", "pride", "base", "approved", "noInfo"];

export class Artist {
  constructor(record) {
    this.id = record.id;
    this.name = record.name || null;
    this.description = record.description || null;
    this.descriptionEn = record.descriptionEn || null;
    this.countries = (record.countries || []).map((code) => new Country(code));
    this.labels = record.labels?.length ? record.labels : ["noInfo"];
    this.updatedAt = record.updatedAt;
  }

  getDominantLabel() {
    return LABEL_PRIORITY.find((label) => this.labels.includes(label)) || "noInfo";
  }

  getDescription(locale) {
    return locale === "uk" ? this.description : this.descriptionEn;
  }

  static recordFromApi(item, updatedAt) {
    return {
      id: item.spotifyId,
      name: item.name || null,
      description: item.description || null,
      descriptionEn: item.descriptionEn || null,
      countries: (item.countries || []).map((country) => country.code),
      labels: (item.listenLabels || []).map((label) => label.name),
      updatedAt,
    };
  }

  // Artists that PhonkersBase does not know are saved too, so they are not requested again and again.
  static notFoundRecord(id, updatedAt) {
    return { id, countries: [], labels: [], updatedAt };
  }
}
