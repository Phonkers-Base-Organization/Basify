export const PHONKERSBASE_API_URL = "https://api.phonkersbase.com/api/v1";
export const AUTHOR_URL = "https://github.com/I2oman";

const PHONKERSBASE_URL = "https://www.phonkersbase.com";

// The website in the given language, optionally with a search for an artist.
export function getPhonkersbaseUrl(locale, search) {
  const query = search ? `?${new URLSearchParams({ search })}` : "";
  return `${PHONKERSBASE_URL}/${locale}${query}`;
}

export function getFlagUrl(size, countryCode) {
  return `https://flagcdn.com/${size}/${countryCode}.png`;
}
