import { phonkersbaseLogoSvg } from "../constants/icons.js";
import { AUTHOR_URL, getPhonkersbaseUrl } from "../constants/links.js";
import { SECOND_MS } from "../constants/time.js";
import { getLocale, getPartName, t } from "../locales/index.js";
import { Database } from "../services/database.js";
import { MAX_VISIBLE_POPUPS, POPUP_MODES, Settings, STORAGE_LIMITS_MB } from "../services/settings.js";
import { Diagnostics } from "../spotify/diagnostics.js";
import { Button, NumberInput, SegmentedControl, Toggle } from "./controls.js";
import { h, useLiveValue } from "./react.js";

const USAGE_REFRESH_MS = 3000;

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

// One setting with its texts and its control. Everything else is passed on to the control.
function SettingRow({ name, textKey, control, disabled = false, ...props }) {
  const label = t(textKey);
  return h(
    Row,
    { label, description: t(`${textKey}Description`), disabled },
    h(control, {
      label,
      value: Settings.get()[name],
      disabled,
      onChange: (value) => Settings.update({ [name]: value }),
      ...props,
    }),
  );
}

function CacheRow() {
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
  const description = t("savedDataDescription", { used: usedMb, limit: Settings.get().storageLimitMb });
  return h(Row, { label: t("savedData"), description }, h(Button, { onClick: clear }, t("clearCache")));
}

function ResetRow() {
  const reset = () => {
    Settings.reset();
    Spicetify.showNotification(t("settingsResetNotification"));
  };
  return h(
    Row,
    { label: t("resetSettings"), description: t("resetSettingsDescription") },
    h(Button, { onClick: reset }, t("resetButton")),
  );
}

// Only a heading until it's clicked.
function DiagnosticsSection() {
  const parts = useLiveValue(Diagnostics.changed, Diagnostics.list);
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
          label: h("div", { className: `basify-settings-part${ok ? "" : " is-broken"}` }, getPartName(part)),
          description: ok ? null : `${t("notWorking")}: ${detail}`,
        }),
      ),
    ),
  );
}

function Link({ href, children }) {
  return h("a", { href, target: "_blank", rel: "noopener noreferrer" }, children);
}

function InfoSection() {
  return h(
    "div",
    { className: "basify-settings-info" },
    h("div", null, t("poweredBy"), h("span", { dangerouslySetInnerHTML: { __html: phonkersbaseLogoSvg } })),
    h(
      "div",
      null,
      t("allInformationTakenFrom"),
      h(Link, { href: getPhonkersbaseUrl(getLocale()) }, "phonkersbase.com"),
    ),
    h("div", null, t("createdBy"), h(Link, { href: AUTHOR_URL }, AUTHOR_URL.replace("https://", ""))),
  );
}

export function SettingsPage() {
  const { enabled, skipEnabled, popupEnabled, popupDurationMs } = useLiveValue(Settings.changed, Settings.get);
  const withoutSkipping = !skipEnabled;
  const withoutPopups = withoutSkipping || !popupEnabled;

  const toggle = (name, textKey, disabled) => h(SettingRow, { name, textKey, control: Toggle, disabled });
  const choice = (name, textKey, options, disabled) =>
    h(SettingRow, { name, textKey, control: SegmentedControl, options, disabled });
  const number = (name, textKey, props) =>
    h(SettingRow, { name, textKey, control: NumberInput, disabled: withoutPopups, min: 1, ...props });

  // A disabled fieldset disables every control inside it.
  const content = h(
    "fieldset",
    { className: "basify-settings-content", disabled: !enabled },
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
      number("popupDurationMs", "popupDuration", {
        max: 60,
        step: 0.5,
        value: popupDurationMs / SECOND_MS,
        onChange: (seconds) => Settings.update({ popupDurationMs: seconds * SECOND_MS }),
      }),
      number("visibleToastLimit", "visiblePopupLimit", { max: MAX_VISIBLE_POPUPS }),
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
      h(CacheRow),
      h(ResetRow),
    ),
    enabled && h(DiagnosticsSection),
  );
  return h(Spicetify.React.Fragment, null, content, h(InfoSection));
}
