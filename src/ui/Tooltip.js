import { createElement, injectStyles } from "./styles.js";

const SCREEN_MARGIN = 8;

export class Tooltip {
  static element = null;
  static target = null;

  // `getText` runs each time the tooltip opens, so it always uses the current language.
  static attach(target, getText) {
    target.addEventListener("mouseenter", () => Tooltip.show(target, getText()));
    target.addEventListener("mouseleave", () => Tooltip.hide(target));
  }

  static show(target, text) {
    if (!text) return;
    Tooltip.injectStyles();
    if (!Tooltip.element?.isConnected) {
      Tooltip.element = createElement("div", "basify-tooltip");
      Tooltip.element.setAttribute("role", "tooltip");
      document.body.appendChild(Tooltip.element);
    }
    Tooltip.target = target;
    Tooltip.element.textContent = text;
    const anchor = target.getBoundingClientRect();
    const size = Tooltip.element.getBoundingClientRect();
    const left = anchor.left + anchor.width / 2 - size.width / 2;
    const above = anchor.top - size.height - 6;
    Tooltip.element.style.left = `${Math.max(SCREEN_MARGIN, Math.min(left, innerWidth - size.width - SCREEN_MARGIN))}px`;
    Tooltip.element.style.top = `${above >= SCREEN_MARGIN ? above : anchor.bottom + 6}px`;
    Tooltip.element.classList.add("is-visible");
  }

  static hide(target) {
    if (target && target !== Tooltip.target) return;
    Tooltip.target = null;
    Tooltip.element?.classList.remove("is-visible");
  }

  // Rows and bars are recreated while the pointer rests on them, and then no "mouseleave" is sent.
  static hideWhenTargetIsGone() {
    if (Tooltip.target && !Tooltip.target.isConnected) Tooltip.hide();
  }

  static injectStyles() {
    injectStyles(
      "basify-tooltip-style",
      `
      .basify-tooltip { position: fixed; left: 0; top: 0; z-index: 99999; max-width: 320px; padding: 8px 12px; border: 1px solid #424242; border-radius: 8px; background: #242424; color: #e3e8eb; font-size: 13px; font-weight: 500; line-height: 1.4; text-align: center; white-space: pre-line; overflow-wrap: anywhere; pointer-events: none; opacity: 0; transition: opacity 0.1s ease; }
      .basify-tooltip.is-visible { opacity: 1; }
    `,
    );
  }
}
