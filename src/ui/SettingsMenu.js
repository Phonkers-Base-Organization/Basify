import { phonkersbaseLogoSvg, settingsSvg } from "../constants/icons.js";
import { BasifyI18n } from "../locales/index.js";
import { Database } from "../services/database.js";
import { MAX_VISIBLE_POPUPS, POPUP_MODES, Settings, STORAGE_LIMITS_MB } from "../services/settings.js";
import { Diagnostics } from "../spotify/diagnostics.js";
import { Button, NumberInput, SegmentedControl, Toggle } from "./controls.js";
import { PowerMenu } from "./PowerMenu.js";
import { createElement, injectStyles } from "./styles.js";

const USAGE_REFRESH_MS = 3000;
const { t } = BasifyI18n;
const h = (...args) => Spicetify.React.createElement(...args);

export class SettingsMenu {
  static button = null;

  static registerButton() {
    if (SettingsMenu.button) return;
    SettingsMenu.injectButtonStyles();
    // The last argument places the button in the right-hand group, beside "What's New".
    SettingsMenu.button = new Spicetify.Topbar.Button(t("settingsTitle"), settingsSvg, SettingsMenu.open, false, true);
    SettingsMenu.button.element.classList.add("basify-topbar-button");
    PowerMenu.attach(SettingsMenu.button.element);
    SettingsMenu.updateDimming();
    Settings.changed.on((_, changedKeys) => {
      if (changedKeys.has("locale")) SettingsMenu.updateTitles();
      if (changedKeys.has("enabled")) SettingsMenu.updateDimming();
    });
  }

  static updateDimming() {
    SettingsMenu.button.element.classList.toggle("is-off", !Settings.get().enabled);
  }

  static updateTitles() {
    const title = t("settingsTitle");
    SettingsMenu.button.label = title;
    const root = document.querySelector(".basify-settings");
    const heading = root?.closest('[role="dialog"], generic-modal')?.querySelector("h1");
    if (heading) heading.textContent = title;
  }

  static open() {
    SettingsMenu.injectStyles();
    const container = createElement("div", "basify-settings");
    Spicetify.PopupModal.display({ title: t("settingsTitle"), content: container, isLarge: true });
    Spicetify.ReactDOM.render(h(SettingsPage), container);
  }

  static injectStyles() {
    injectStyles(
      "basify-settings-style",
      `
      .basify-settings, .basify-settings-content { display: flex; flex-direction: column; gap: 20px; }
      .basify-settings { padding-bottom: 8px; color: #ffffff; font-size: 14px; }
      .basify-settings-content { min-width: 0; margin: 0; padding: 0; border: 0; }
      .basify-settings-content:disabled { opacity: 0.45; filter: grayscale(1); pointer-events: none; }
      .basify-settings-content:disabled .basify-settings-row { opacity: 1; }
      .basify-settings h2 { margin: 0 0 8px; color: #ffffff; font-size: 16px; font-weight: 600; }
      .basify-settings-card { overflow: hidden; border-radius: 12px; background: #242424; }
      .basify-settings-row { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px 24px; padding: 14px 16px; }
      .basify-settings-row + .basify-settings-row { border-top: 1px solid #333333; }
      .basify-settings-row.is-disabled { opacity: 0.45; filter: grayscale(1); }
      .basify-settings-row.is-disabled > :not(.basify-settings-text) { pointer-events: none; }
      .basify-settings-text { flex: 1 1 220px; min-width: 0; }
      .basify-settings-label { font-weight: 500; line-height: 1.35; }
      .basify-settings-description { margin-top: 2px; color: #b3b3b3; font-size: 13px; line-height: 1.4; overflow-wrap: anywhere; }
      .basify-settings-part { display: flex; align-items: center; gap: 8px; }
      .basify-settings-part::before { content: ""; flex: 0 0 auto; width: 8px; height: 8px; border-radius: 50%; background: #1ed760; }
      .basify-settings-part.is-broken::before { background: #ff4d4d; }
      .basify-diagnostics { interpolate-size: allow-keywords; }
      .basify-diagnostics summary { display: flex; align-items: center; gap: 8px; width: fit-content; border-radius: 4px; cursor: pointer; list-style: none; }
      .basify-diagnostics h2 { margin: 0; }
      .basify-diagnostics summary::after { content: ""; width: 6px; height: 6px; margin-top: -4px; border: solid currentColor; border-width: 0 1.5px 1.5px 0; transform: rotate(45deg); transition: transform 0.2s ease, margin 0.2s ease; }
      .basify-diagnostics[open] summary::after { margin-top: 3px; transform: rotate(225deg); }
      .basify-diagnostics summary:focus-visible { outline: 2px solid #ffffff; outline-offset: 4px; }
      .basify-diagnostics::details-content { block-size: 0; overflow: clip; transition: block-size 0.2s ease, content-visibility 0.2s allow-discrete; }
      .basify-diagnostics[open]::details-content { block-size: auto; }
      .basify-diagnostics .basify-settings-card { margin-top: 8px; }
      @media (prefers-reduced-motion: reduce) { .basify-diagnostics summary::after, .basify-diagnostics::details-content { transition: none; } }
      .basify-settings-info { display: flex; flex-direction: column; gap: 4px; color: #b3b3b3; font-size: 13px; }
      .basify-settings-info > div { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
      .basify-settings-info svg { width: 100px; height: auto; }
      .basify-settings-info a { color: #ffffff; }
    `,
    );
  }

  // While Basify is off, these are the only styles on the page until its menu or settings are opened.
  static injectButtonStyles() {
    injectStyles(
      "basify-topbar-button-style",
      `
      .basify-topbar-button button { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; padding: 0; border: 0; border-radius: 50%; background: transparent; cursor: pointer; }
      .basify-topbar-button svg { display: block; width: 32px !important; height: 32px !important; margin: 0 !important; --basify-settings-button-bg: transparent; --basify-settings-button-icon: var(--spice-subtext, #b3b3b3); }
      .basify-topbar-button.is-off svg { opacity: 0.4; }
      .basify-topbar-button button:hover svg { --basify-settings-button-icon: var(--spice-text, #ffffff); }
      .basify-topbar-button button:focus-visible { outline: 2px solid #ffffff; outline-offset: 2px; }
    `,
    );
  }
}

function Row({ label, description, disabled, children }) {
  return h(
    "div",
    { className: `basify-settings-row${disabled ? " is-disabled" : ""}` },
    h(
      "div",
      { className: "basify-settings-text" },
      h("div", { className: "basify-settings-label" }, label),
      description && h("div", { className: "basify-settings-description" }, description),
    ),
    children,
  );
}

function Section({ title, children }) {
  return h("section", null, h("h2", null, title), h("div", { className: "basify-settings-card" }, children));
}

function CacheRow({ limitMb }) {
  const { useEffect, useState } = Spicetify.React;
  const [usedMb, setUsedMb] = useState("…");
  const refresh = async () => setUsedMb(((await Database.getUsageBytes()) / 1024 / 1024).toFixed(1));
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, USAGE_REFRESH_MS);
    return () => clearInterval(timer);
  }, []);
  const clear = async () => {
    await Database.clear();
    await refresh();
    Spicetify.showNotification(t("cacheCleared"));
  };
  return h(
    Row,
    { label: t("savedData"), description: t("savedDataDescription", { used: usedMb, limit: limitMb }) },
    h(Button, { onClick: clear }, t("clearCache")),
  );
}

// Only a heading until it's clicked.
function DiagnosticsSection() {
  const { useEffect, useState } = Spicetify.React;
  const [parts, setParts] = useState(() => Diagnostics.list());
  useEffect(() => Diagnostics.changed.on(() => setParts(Diagnostics.list())), []);
  return h(
    "details",
    { className: "basify-diagnostics" },
    h("summary", null, h("h2", null, t("diagnostics"))),
    h(
      "div",
      { className: "basify-settings-card" },
      parts.map(({ part, ok, detail }) =>
        h(Row, {
          key: part,
          label: h("div", { className: `basify-settings-part${ok ? "" : " is-broken"}` }, BasifyI18n.partName(part)),
          description: ok ? null : `${t("notWorking")}: ${detail}`,
        }),
      ),
    ),
  );
}

function InfoSection() {
  const link = (href, text) => h("a", { href, target: "_blank", rel: "noopener noreferrer" }, text);
  return h(
    "div",
    { className: "basify-settings-info" },
    h("div", null, t("poweredBy"), h("span", { dangerouslySetInnerHTML: { __html: phonkersbaseLogoSvg } })),
    h(
      "div",
      null,
      t("allInformationTakenFrom"),
      link(`https://www.phonkersbase.com/${BasifyI18n.getLocale()}`, "phonkersbase.com"),
    ),
    h("div", null, t("createdBy"), link("https://github.com/I2oman", "github.com/I2oman")),
  );
}

function SettingsPage() {
  const { useEffect, useState } = Spicetify.React;
  const [settings, setSettings] = useState(() => Settings.get());
  useEffect(() => Settings.changed.on(setSettings), []);

  const toggle = (key, textKey, disabled = false) =>
    h(
      Row,
      { key, label: t(textKey), description: t(`${textKey}Description`), disabled },
      h(Toggle, {
        label: t(textKey),
        value: settings[key],
        disabled,
        onChange: (value) => Settings.update({ [key]: value }),
      }),
    );
  const number = (key, textKey, { factor = 1, disabled, ...limits }) =>
    h(
      Row,
      { key, label: t(textKey), description: t(`${textKey}Description`), disabled },
      h(NumberInput, {
        label: t(textKey),
        value: settings[key] / factor,
        disabled,
        ...limits,
        onChange: (value) => Settings.update({ [key]: value * factor }),
      }),
    );
  const choice = (key, textKey, options, disabled = false) =>
    h(
      Row,
      { key, label: t(textKey), description: t(`${textKey}Description`), disabled },
      h(SegmentedControl, {
        label: t(textKey),
        value: settings[key],
        options,
        disabled,
        onChange: (value) => Settings.update({ [key]: value }),
      }),
    );
  const withoutSkipping = !settings.skipEnabled;
  const withoutPopups = withoutSkipping || !settings.popupEnabled;

  // A disabled fieldset disables every control inside it.
  const content = h(
    "fieldset",
    { className: "basify-settings-content", disabled: !settings.enabled },
    h(
      Section,
      { title: t("language") },
      choice("locale", "locale", [
        { value: "en", label: "English" },
        { value: "uk", label: "Українська" },
      ]),
    ),
    h(Section, { title: t("skipping") }, toggle("skipEnabled", "skipTracks")),
    h(
      Section,
      { title: t("skipStatusFilter") },
      toggle("skipBlockedArtists", "blocked", withoutSkipping),
      toggle("skipWarningArtists", "warning", withoutSkipping),
      toggle("skipUnknownArtists", "unknown", withoutSkipping),
    ),
    h(
      Section,
      { title: t("popup") },
      toggle("popupEnabled", "showSkipPopup", withoutSkipping),
      choice(
        "popupMode",
        "popupMode",
        POPUP_MODES.map((mode) => ({ value: mode, label: t(`popupModes.${mode}`) })),
        withoutPopups,
      ),
      number("popupDurationMs", "popupDuration", { factor: 1000, min: 1, max: 60, step: 0.5, disabled: withoutPopups }),
      number("visibleToastLimit", "visiblePopupLimit", { min: 1, max: MAX_VISIBLE_POPUPS, disabled: withoutPopups }),
    ),
    h(
      Section,
      { title: t("nowPlaying") },
      toggle("formatNowPlayingBar", "highlightNowPlayingBar"),
      toggle("showSidebarGlow", "showSidebarGlow"),
    ),
    h(
      Section,
      { title: t("artistNames") },
      toggle("formatNowPlayingArtistName", "formatArtistNames"),
      toggle("showNowPlayingArtistStatusShape", "showStatusShapes"),
      toggle("showNowPlayingArtistFlags", "showArtistFlags"),
      toggle("emojiFlags", "useEmojiFlags"),
    ),
    h(Section, { title: t("playlistRating") }, toggle("showPlaylistRating", "showPlaylistRating")),
    h(
      Section,
      { title: t("storage") },
      choice(
        "storageLimitMb",
        "storageLimit",
        STORAGE_LIMITS_MB.map((limit) => ({ value: limit, label: t("megabytes", { amount: limit }) })),
      ),
      h(CacheRow, { limitMb: settings.storageLimitMb }),
      h(
        Row,
        { label: t("resetSettings"), description: t("resetSettingsDescription") },
        h(
          Button,
          {
            onClick: () => {
              Settings.reset();
              Spicetify.showNotification(t("settingsResetNotification"));
            },
          },
          t("resetButton"),
        ),
      ),
    ),
    settings.enabled && h(DiagnosticsSection),
  );
  return h(Spicetify.React.Fragment, null, content, h(InfoSection));
}
