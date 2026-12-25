import { Colors } from "../constants/theme.js";
import { centerOn, createElement, defineStyles } from "./styles.js";

const SCREEN_MARGIN = 8;
const GAP = 6;

const injectStyles = defineStyles(
  "tooltip",
  `
  .basify-tooltip { position: fixed; left: 0; top: 0; z-index: 99999; max-width: 320px; padding: 8px 12px; border: 1px solid ${Colors.border}; border-radius: 8px; background: ${Colors.surface}; color: ${Colors.textSoft}; font-size: 13px; font-weight: 500; line-height: 1.4; text-align: center; white-space: pre-line; overflow-wrap: anywhere; pointer-events: none; opacity: 0; transition: opacity 0.1s ease; }
  .basify-tooltip.is-visible { opacity: 1; }
`,
);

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
    injectStyles();
    if (!Tooltip.element?.isConnected) {
      Tooltip.element = createElement("div", "basify-tooltip");
      Tooltip.element.setAttribute("role", "tooltip");
      document.body.appendChild(Tooltip.element);
    }
    Tooltip.target = target;
    const { element } = Tooltip;
    element.textContent = text;
    const anchor = target.getBoundingClientRect();
    const { width, height } = element.getBoundingClientRect();
    const above = anchor.top - height - GAP;
    element.style.left = `${centerOn(anchor, width)}px`;
    element.style.top = `${above >= SCREEN_MARGIN ? above : anchor.bottom + GAP}px`;
    element.classList.add("is-visible");
  }

  static hide(target) {
    if (target !== Tooltip.target) return;
    Tooltip.target = null;
    Tooltip.element?.classList.remove("is-visible");
  }

  // Rows and bars are recreated while the pointer rests on them, and then no "mouseleave" is sent.
  static hideWhenTargetIsGone() {
    if (Tooltip.target && !Tooltip.target.isConnected) Tooltip.hide(Tooltip.target);
  }
}
