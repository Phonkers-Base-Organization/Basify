import { CARD_RADIUS, Colors, REDUCED_MOTION } from "../constants/theme.js";
import { t } from "../locales/index.js";
import { Settings } from "../services/settings.js";
import { h } from "./react.js";
import { SettingsPage } from "./SettingsPage.js";
import { createElement, defineStyles } from "./styles.js";

const injectStyles = defineStyles(
  "settings",
  `
  .basify-settings, .basify-settings-content { display: flex; flex-direction: column; gap: 20px; }
  .basify-settings { padding-bottom: 8px; color: ${Colors.white}; font-size: 14px; }
  .basify-settings-content { min-width: 0; margin: 0; padding: 0; border: 0; }
  .basify-settings-content:disabled { opacity: 0.45; filter: grayscale(1); pointer-events: none; }
  .basify-settings-content:disabled .basify-settings-row { opacity: 1; }
  .basify-settings h2 { margin: 0 0 8px; color: ${Colors.white}; font-size: 16px; font-weight: 600; }
  .basify-settings-card { overflow: hidden; border-radius: ${CARD_RADIUS}px; background: ${Colors.surface}; }
  .basify-settings-row { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px 24px; padding: 14px 16px; }
  .basify-settings-row + .basify-settings-row { border-top: 1px solid ${Colors.divider}; }
  .basify-settings-row.is-disabled { opacity: 0.45; filter: grayscale(1); }
  .basify-settings-row.is-disabled > :not(.basify-settings-text) { pointer-events: none; }
  .basify-settings-text { flex: 1 1 220px; min-width: 0; }
  .basify-settings-label { font-weight: 500; line-height: 1.35; }
  .basify-settings-description { margin-top: 2px; color: ${Colors.textMuted}; font-size: 13px; line-height: 1.4; overflow-wrap: anywhere; }
  .basify-settings-part { display: flex; align-items: center; gap: 8px; }
  .basify-settings-part::before { content: ""; flex: 0 0 auto; width: 8px; height: 8px; border-radius: 50%; background: ${Colors.green}; }
  .basify-settings-part.is-broken::before { background: ${Colors.red}; }
  .basify-diagnostics { interpolate-size: allow-keywords; }
  .basify-diagnostics summary { display: flex; align-items: center; gap: 8px; width: fit-content; border-radius: 4px; cursor: pointer; list-style: none; }
  .basify-diagnostics h2 { margin: 0; }
  .basify-diagnostics summary::after { content: ""; width: 6px; height: 6px; margin-top: -4px; border: solid currentColor; border-width: 0 1.5px 1.5px 0; transform: rotate(45deg); transition: transform 0.2s ease, margin 0.2s ease; }
  .basify-diagnostics[open] summary::after { margin-top: 3px; transform: rotate(225deg); }
  .basify-diagnostics summary:focus-visible { outline: 2px solid ${Colors.white}; outline-offset: 4px; }
  .basify-diagnostics::details-content { block-size: 0; overflow: clip; transition: block-size 0.2s ease, content-visibility 0.2s allow-discrete; }
  .basify-diagnostics[open]::details-content { block-size: auto; }
  .basify-diagnostics .basify-settings-card { margin-top: 8px; }
  ${REDUCED_MOTION} { .basify-diagnostics summary::after, .basify-diagnostics::details-content { transition: none; } }
  .basify-settings-info { display: flex; flex-direction: column; gap: 4px; color: ${Colors.textMuted}; font-size: 13px; }
  .basify-settings-info > div { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .basify-settings-info svg { width: 100px; height: auto; }
  .basify-settings-info a { color: ${Colors.white}; }
`,
);

export class SettingsWindow {
  static open() {
    injectStyles();
    const container = createElement("div", "basify-settings");
    Spicetify.PopupModal.display({ title: t("settingsTitle"), content: container, isLarge: true });
    Spicetify.ReactDOM.render(h(SettingsPage), container);
    const stopTranslating = Settings.onChange("locale", () => SettingsWindow.translateTitle(container));
    SettingsWindow.onClose(container, () => {
      stopTranslating();
      Spicetify.ReactDOM.unmountComponentAtNode(container);
    });
  }

  static translateTitle(container) {
    const heading = container.closest('[role="dialog"], generic-modal')?.querySelector("h1");
    if (heading) heading.textContent = t("settingsTitle");
  }

  // Closing the window only removes it from the page, so its timers and listeners have to be stopped here.
  static onClose(container, listener) {
    const observer = new MutationObserver(() => {
      if (container.isConnected) return;
      observer.disconnect();
      listener();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }
}
