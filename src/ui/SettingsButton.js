import { settingsSvg } from "../constants/icons.js";
import { FOCUS_RING, ThemeColors } from "../constants/theme.js";
import { t } from "../locales/index.js";
import { Settings } from "../services/settings.js";
import { PowerMenu } from "./PowerMenu.js";
import { SettingsWindow } from "./SettingsWindow.js";
import { defineStyles } from "./styles.js";

// While Basify is off, these are the only styles on the page until its menu or settings are opened.
const injectStyles = defineStyles(
  "topbar-button",
  `
  .basify-topbar-button button { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; padding: 0; border: 0; border-radius: 50%; background: transparent; cursor: pointer; }
  .basify-topbar-button svg { display: block; width: 32px !important; height: 32px !important; color: ${ThemeColors.subtext}; }
  .basify-topbar-button.is-off svg { opacity: 0.4; }
  .basify-topbar-button button:hover svg { color: ${ThemeColors.text}; }
  .basify-topbar-button button:focus-visible { ${FOCUS_RING} }
`,
);

// Basify's button in the top bar. It stays there while Basify is off.
export class SettingsButton {
  static button = null;

  static start() {
    injectStyles();
    // The last argument places the button in the right-hand group, beside "What's New".
    SettingsButton.button = new Spicetify.Topbar.Button(
      t("settingsTitle"),
      settingsSvg,
      SettingsWindow.open,
      false,
      true,
    );
    const { button } = SettingsButton;
    button.element.classList.add("basify-topbar-button");
    PowerMenu.attach(button.element);
    const updateDimming = (isEnabled) => button.element.classList.toggle("is-off", !isEnabled);
    updateDimming(Settings.get().enabled);
    Settings.onChange("enabled", updateDimming);
    Settings.onChange("locale", () => {
      button.label = t("settingsTitle");
    });
  }
}
