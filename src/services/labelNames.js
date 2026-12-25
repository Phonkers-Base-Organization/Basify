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
const LOOKALIKE = new RegExp(`[${Object.keys(LOOKALIKES).join("")}]`, "g");
const WORD_CHARACTER = /[\p{L}\p{N}]/u;
const SHORT_NAME_LENGTH = 2;
// Text allowed before a very short name: nothing, a copyright mark and year, or anything ending with a separator.
const SHORT_NAME_PREFIX = /^(?:(?:\([cp]\)|[©℗])?\s*(?:\d{4}\s+)?|.*[/|,;:•·()[\]–—-]\s*)$/u;

// The same name in different spellings gives the same result.
export function normalizeName(text) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(LOOKALIKE, (letter) => LOOKALIKES[letter])
    .replace(/[’‘`]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

// "Форманта (Formanta)" and "LIFESTYLE / LIFESTYLE LABEL" are two names each.
export function splitNames(name) {
  const names = name.split(/\s\/\s|[()]/).map(normalizeName);
  return [...new Set(names.filter(Boolean))];
}

// True when the text contains the complete name as separate words. Both have to be normalized.
export function containsName(text, name) {
  for (let index = text.indexOf(name); index !== -1; index = text.indexOf(name, index + 1)) {
    const before = text.slice(0, index);
    const isWholeWord =
      !WORD_CHARACTER.test(before.at(-1) ?? "") && !WORD_CHARACTER.test(text[index + name.length] ?? "");
    if (isWholeWord && (name.length > SHORT_NAME_LENGTH || SHORT_NAME_PREFIX.test(before))) return true;
  }
  return false;
}
