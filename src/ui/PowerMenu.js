import { Settings } from "../services/settings.js";
import { Toggle } from "./controls.js";
import { createElement, injectStyles } from "./styles.js";

const NAME = "Basify";
const SCREEN_MARGIN = 8;
const GAP = 8;
const PADDING = 10;
// The switch has a radius of 12, so a card around it needs this much more to stay concentric.
const CARD_RADIUS = 12 + PADDING;

// The small menu with the on/off switch. It opens with a right-click on Basify's button in the top bar.
export class PowerMenu {
  static element = null;
  static closing = null;

  static attach(anchor) {
    anchor.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (PowerMenu.element) PowerMenu.close();
      else PowerMenu.open(anchor);
    });
  }

  static open(anchor) {
    PowerMenu.injectStyles();
    const element = createElement("div", "basify-power-menu");
    PowerMenu.element = element;
    document.body.appendChild(element);
    Spicetify.ReactDOM.render(Spicetify.React.createElement(PowerSwitch), element);
    PowerMenu.place(anchor);
    PowerMenu.closeWhenLeft(anchor);
  }

  static place(anchor) {
    const button = anchor.getBoundingClientRect();
    const { width } = PowerMenu.element.getBoundingClientRect();
    const left = button.left + button.width / 2 - width / 2;
    PowerMenu.element.style.left = `${Math.max(SCREEN_MARGIN, Math.min(left, innerWidth - width - SCREEN_MARGIN))}px`;
    PowerMenu.element.style.top = `${button.bottom + GAP}px`;
  }

  static closeWhenLeft(anchor) {
    PowerMenu.closing = new AbortController();
    const options = { capture: true, signal: PowerMenu.closing.signal };
    document.addEventListener(
      "pointerdown",
      (event) => {
        // A second right-click on the button closes the menu in its own handler.
        const isRightClick = event.button === 2 || event.ctrlKey;
        if (PowerMenu.element.contains(event.target) || (isRightClick && anchor.contains(event.target))) return;
        PowerMenu.close();
      },
      options,
    );
    document.addEventListener(
      "keydown",
      (event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        PowerMenu.close();
        anchor.querySelector("button")?.focus();
      },
      options,
    );
    window.addEventListener("resize", PowerMenu.close, options);
  }

  static close() {
    PowerMenu.closing?.abort();
    PowerMenu.closing = null;
    if (!PowerMenu.element) return;
    Spicetify.ReactDOM.unmountComponentAtNode(PowerMenu.element);
    PowerMenu.element.remove();
    PowerMenu.element = null;
  }

  // The top bar moves Spotify's window when it is dragged, so the menu has to opt out of that to be clickable.
  static injectStyles() {
    injectStyles(
      "basify-power-menu-style",
      `
      .basify-power-menu { position: fixed; z-index: 9999; display: flex; align-items: center; gap: 14px; padding: ${PADDING - 1}px ${PADDING - 1}px ${PADDING - 1}px 16px; border: 1px solid #424242; border-radius: ${CARD_RADIUS}px; background: #242424; color: #ffffff; font-size: 14px; font-weight: 500; line-height: 24px; box-shadow: 0 12px 40px rgba(0, 0, 0, 0.45); -webkit-app-region: no-drag; }
    `,
    );
  }
}

function PowerSwitch() {
  const { createElement: h, Fragment, useEffect, useState } = Spicetify.React;
  const [enabled, setEnabled] = useState(() => Settings.get().enabled);
  useEffect(() => Settings.changed.on((settings) => setEnabled(settings.enabled)), []);
  return h(
    Fragment,
    null,
    h("span", null, NAME),
    h(Toggle, { label: NAME, value: enabled, onChange: (value) => Settings.update({ enabled: value }) }),
  );
}
