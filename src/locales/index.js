import { Settings } from "../services/settings.js";

const BasifyLocales = {
  en: {
    settingsTitle: "Basify Settings",
    language: "Language",
    locale: "Locale",
    localeDescription: "Choose the language used in Basify settings and popup messages.",
    skipping: "Skipping",
    skipTracks: "Skip tracks",
    skipTracksDescription: "Automatically skip tracks based on the selected filters below.",
    skipStatusFilter: "Skip filters",
    blocked: "Blocked",
    blockedDescription: "Skip blocked artists and tracks released by blocked distributors.",
    warning: "Warning",
    warningDescription: "Skip artists with a warning trust label.",
    unknown: "Unknown",
    unknownDescription:
      "Skip artists whose country of origin is not confirmed. This does not affect artists that are not in Phonkersbase.",
    popup: "Popup",
    showSkipPopup: "Show skip popup",
    showSkipPopupDescription: "Show a notification when Basify skips a track.",
    popupDuration: "Popup duration",
    popupDurationDescription: "How long each skip popup stays visible, in seconds.",
    visiblePopupLimit: "Visible popup limit",
    visiblePopupLimitDescription: "Maximum number of skip popups visible at once.",
    flags: "Flags",
    useEmojiFlags: "Use emoji flags",
    useEmojiFlagsDescription: "Display country flags as emojis instead of flat rectangular icons.",
    nowPlaying: "Now Playing Bar",
    highlightNowPlayingBar: "Highlight now playing bar",
    highlightNowPlayingBarDescription:
      "Change the now playing bar background based on the current track's trust level, using all artists and the distributor.",
    formatArtistNames: "Format artist names",
    formatArtistNamesDescription: "Color artist names in the now playing bar based on their trust level.",
    showStatusShapes: "Show status shapes",
    showStatusShapesDescription:
      "Show a small status shape next to each artist name in the now playing bar: blocked square, warning triangle, approved circle, etc.",
    showArtistFlags: "Show artist flags",
    showArtistFlagsDescription: "Show country flags next to artist names in the now playing bar.",
    playlistRating: "Playlist Safety",
    showPlaylistRating: "Show playlist safety rating",
    showPlaylistRatingDescription: "Show a gauge and the percentage of blocked tracks in the playlist header.",
    storage: "Storage",
    storageLimit: "Storage limit",
    storageLimitDescription:
      "How much disk space saved artists, labels and playlists may use. When it is full, the data you haven't used for the longest time is deleted first.",
    savedData: "Saved data",
    savedDataDescription: "{used} MB of {limit} MB used. Clearing it doesn't change your settings.",
    clearCache: "Clear cache",
    cacheCleared: "Basify cache cleared",
    reset: "Reset",
    clearBasifyData: "Clear Basify data",
    clearBasifyDataDescription: "Reset Basify settings to default.",
    resetButton: "Reset",
    settingsResetNotification: "Basify settings have been reset",
    poweredBy: "Powered by",
    allInformationTakenFrom: "All information is taken from the database at:",
    createdBy: "Created by",
    trust: {
      pride: "Our pride",
      base: "Based",
      approved: "You can listen",
      warning: "Be careful",
      blocked: "Don't listen",
      unknown: "Origin not confirmed",
      noInfo: "No artist info",
      blockedDistributor: "Blocked distributor",
    },
    unknownOrigin: "Unknown origin",
    trackSkipped: "Track skipped",
    unknownTrack: "Unknown track",
    unknownArtist: "Unknown artist",
    unknownDistributor: "Unknown distributor",
    trackBlocked: "Track blocked",
    tracksSkipped: "Tracks skipped: {count}",
    nothingToPlay: "Nothing to play",
    nothingToPlayDescription: "Every track here is blocked by your skip filters.",
    updated: "Basify was updated",
    updatedDescription: "Some of your settings may have been corrupted or reset, so please double-check them.",
    openSettings: "Open settings",
    close: "Close",
    popupMode: "Popup style",
    popupModeDescription:
      "Grouped merges long runs of skips into one list. Stack shows every popup. Summary always uses one list.",
    popupModes: { grouped: "Grouped", stack: "Stack", summary: "Summary" },
    popupsPerRun: "Popups per skip run",
    popupsPerRunDescription:
      "When more tracks than this are skipped in a row, their popups merge into one list. Can't be higher than the visible popup limit.",
    rating: {
      good: "Good",
      mild: "Mild",
      bad: "Bad",
      noFilters: "No filters selected",
      noFiltersHint: "Turn on a skip filter in Basify settings.",
      checking: "Checking tracks…",
      unavailable: "Not available",
      progress: "Checked {checked} of {total} tracks",
      summary: "{blocked} of {total} tracks blocked",
      tracks: "Tracks",
      blockedArtists: "With blocked artists",
      blockedDistributors: "From blocked distributors",
      warning: "With a warning",
      unknown: "Origin not confirmed",
      noInfo: "Without information",
      notChecked: "Not checked",
    },
  },
  uk: {
    settingsTitle: "Налаштування Basify",
    language: "Мова",
    locale: "Мова інтерфейсу",
    localeDescription: "Оберіть мову для налаштувань Basify і сповіщень.",
    skipping: "Пропуск треків",
    skipTracks: "Пропускати треки",
    skipTracksDescription: "Автоматично пропускати треки за вибраними нижче фільтрами.",
    skipStatusFilter: "Фільтри пропуску",
    blocked: "Заблоковані",
    blockedDescription: "Пропускати заблокованих артистів і треки, випущені заблокованими дистрибʼюторами.",
    warning: "Попередження",
    warningDescription: "Пропускати артистів із міткою довіри «Будь обережний».",
    unknown: "Невідомі",
    unknownDescription:
      "Пропускати артистів, країна походження яких не підтверджена. Це не впливає на артистів, яких немає у Phonkersbase.",
    popup: "Сповіщення",
    showSkipPopup: "Показувати сповіщення про пропуск",
    showSkipPopupDescription: "Показувати сповіщення, коли Basify пропускає трек.",
    popupDuration: "Тривалість сповіщення",
    popupDurationDescription: "Скільки секунд кожне сповіщення про пропуск залишається видимим.",
    visiblePopupLimit: "Ліміт видимих сповіщень",
    visiblePopupLimitDescription: "Максимальна кількість сповіщень про пропуск, видимих одночасно.",
    flags: "Прапори",
    useEmojiFlags: "Використовувати емодзі-прапори",
    useEmojiFlagsDescription: "Показувати прапори країн як емодзі замість пласких прямокутних іконок.",
    nowPlaying: "Панель поточного треку",
    highlightNowPlayingBar: "Підсвічувати панель поточного треку",
    highlightNowPlayingBarDescription:
      "Змінювати фон панелі поточного треку відповідно до рівня довіри треку, враховуючи всіх артистів і дистрибʼютора.",
    formatArtistNames: "Форматувати імена артистів",
    formatArtistNamesDescription:
      "Забарвлювати імена артистів на панелі поточного треку відповідно до їхнього рівня довіри.",
    showStatusShapes: "Показувати позначки статусу",
    showStatusShapesDescription:
      "Показувати маленьку позначку статусу біля імені кожного артиста на панелі поточного треку: квадрат для заблокованих, трикутник для попереджень, коло для схвалених тощо.",
    showArtistFlags: "Показувати прапори артистів",
    showArtistFlagsDescription:
      "Показувати прапори країн походження артистів біля їхніх імен на панелі поточного треку.",
    playlistRating: "Безпека плейлиста",
    showPlaylistRating: "Показувати рейтинг безпеки плейлиста",
    showPlaylistRatingDescription: "Показувати кругову шкалу та відсоток заблокованих треків у шапці плейлиста.",
    storage: "Сховище",
    storageLimit: "Ліміт сховища",
    storageLimitDescription:
      "Скільки місця на диску можуть займати збережені артисти, лейбли та плейлисти. Коли місце закінчується, першими видаляються дані, які найдовше не використовувалися.",
    savedData: "Збережені дані",
    savedDataDescription: "Використано {used} МБ із {limit} МБ. Очищення не змінює ваших налаштувань.",
    clearCache: "Очистити кеш",
    cacheCleared: "Кеш Basify очищено",
    reset: "Скидання",
    clearBasifyData: "Очистити дані Basify",
    clearBasifyDataDescription: "Скинути налаштування Basify до стандартних.",
    resetButton: "Скинути",
    settingsResetNotification: "Налаштування Basify скинуто",
    poweredBy: "За підтримки",
    allInformationTakenFrom: "Усю інформацію взято з бази даних:",
    createdBy: "Створив",
    trust: {
      pride: "Наша гордість",
      base: "Базований",
      approved: "Можеш слухати",
      warning: "Будь обережний",
      blocked: "Не слухай це",
      unknown: "Походження не підтверджено",
      noInfo: "Немає інформації про артиста",
      blockedDistributor: "Заблокований дистрибʼютор",
    },
    unknownOrigin: "Невідоме походження",
    trackSkipped: "Трек пропущено",
    unknownTrack: "Невідомий трек",
    unknownArtist: "Невідомий артист",
    unknownDistributor: "Невідомий дистрибʼютор",
    trackBlocked: "Трек заблоковано",
    tracksSkipped: "Пропущено треків: {count}",
    nothingToPlay: "Немає що відтворити",
    nothingToPlayDescription: "Усі треки тут заблоковані вашими фільтрами пропуску.",
    updated: "Basify оновлено",
    updatedDescription: "Деякі ваші налаштування могли пошкодитися або скинутися, тому перевірте їх, будь ласка.",
    openSettings: "Відкрити налаштування",
    close: "Закрити",
    popupMode: "Стиль сповіщень",
    popupModeDescription:
      "«Групи» обʼєднують довгі серії пропусків в один список. «Стос» показує кожне сповіщення. «Підсумок» завжди використовує один список.",
    popupModes: { grouped: "Групи", stack: "Стос", summary: "Підсумок" },
    popupsPerRun: "Сповіщень за серію пропусків",
    popupsPerRunDescription:
      "Якщо поспіль пропущено більше треків, їхні сповіщення обʼєднуються в один список. Не може перевищувати ліміт видимих сповіщень.",
    rating: {
      good: "Добре",
      mild: "Помірно",
      bad: "Погано",
      noFilters: "Фільтри не вибрано",
      noFiltersHint: "Увімкніть фільтр пропуску в налаштуваннях Basify.",
      checking: "Перевірка треків…",
      unavailable: "Недоступно",
      progress: "Перевірено треків: {checked} з {total}",
      summary: "Заблоковано треків: {blocked} з {total}",
      tracks: "Треки",
      blockedArtists: "Із заблокованими артистами",
      blockedDistributors: "Від заблокованих дистрибʼюторів",
      warning: "З попередженням",
      unknown: "Походження не підтверджено",
      noInfo: "Без інформації",
      notChecked: "Не перевірено",
    },
  },
};

const DEFAULT_LOCALE = "en";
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

export class BasifyI18n {
  static getLocale() {
    return Settings.get().locale;
  }

  // Text for a key, with placeholders such as {total} replaced by the given values.
  static t(key, values = {}) {
    const text =
      lookUp(BasifyLocales[BasifyI18n.getLocale()], key) ?? lookUp(BasifyLocales[DEFAULT_LOCALE], key) ?? key;
    return text.replace(/\{(\w+)\}/g, (placeholder, name) => values[name] ?? placeholder);
  }

  static countryName(countryCode) {
    const locale = BasifyI18n.getLocale();
    const customName = COUNTRY_NAMES[countryCode.toLowerCase()]?.[locale];
    if (customName) return customName;
    try {
      if (!regionNames.has(locale)) regionNames.set(locale, new Intl.DisplayNames([locale], { type: "region" }));
      return regionNames.get(locale).of(countryCode.toUpperCase());
    } catch {
      return countryCode.toUpperCase();
    }
  }
}
