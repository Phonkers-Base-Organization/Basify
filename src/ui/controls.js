import { CARD_RADIUS, Colors, FOCUS_RING, REDUCED_MOTION } from "../constants/theme.js";
import { getInnerRadius } from "./corners.js";
import { h } from "./react.js";
import { defineStyles } from "./styles.js";

const CONTROL_RADIUS = getInnerRadius(CARD_RADIUS, 16);
const SEGMENT_PADDING = 3;
const SEGMENT_RADIUS = getInnerRadius(CONTROL_RADIUS, SEGMENT_PADDING);

// Both edges of a thumb travel the same way, but the back one starts later. In between the thumb is stretched.
const FRONT_EDGE = "0.2s cubic-bezier(0.3, 0, 0.3, 1)";
const BACK_EDGE = "0.2s cubic-bezier(0.3, 0, 0.3, 1) 0.055s";

const injectControlStyles = defineStyles(
  "controls",
  `
  .basify-toggle { position: relative; flex: 0 0 auto; width: 44px; height: 24px; padding: 0; border: 0; border-radius: 12px; background: ${Colors.control}; cursor: pointer; transition: background-color 0.255s ease; }
  .basify-toggle[aria-checked="true"] { background: ${Colors.green}; }
  .basify-toggle-thumb { position: absolute; top: 3px; bottom: 3px; left: 3px; right: 23px; border-radius: 9px; background: ${Colors.white}; transition: left ${FRONT_EDGE}, right ${BACK_EDGE}; }
  .basify-toggle[aria-checked="true"] .basify-toggle-thumb { left: 23px; right: 3px; transition: right ${FRONT_EDGE}, left ${BACK_EDGE}; }
  .basify-toggle:disabled { cursor: default; }

  @property --basify-left { syntax: "<percentage>"; inherits: true; initial-value: 0%; }
  @property --basify-right { syntax: "<percentage>"; inherits: true; initial-value: 0%; }
  .basify-segments { position: relative; display: grid; flex: 0 0 auto; padding: ${SEGMENT_PADDING}px; border-radius: ${CONTROL_RADIUS}px; background: ${Colors.background}; font-size: 14px; font-weight: 500; line-height: 1.2; }
  .basify-segments.moves-right { transition: --basify-right ${FRONT_EDGE}, --basify-left ${BACK_EDGE}; }
  .basify-segments.moves-left { transition: --basify-left ${FRONT_EDGE}, --basify-right ${BACK_EDGE}; }
  .basify-segments button, .basify-segments-active span { padding: 7px 14px; border: 0; background: none; font: inherit; text-align: center; white-space: nowrap; }
  .basify-segments button { position: relative; border-radius: ${SEGMENT_RADIUS}px; color: ${Colors.textMuted}; cursor: pointer; }
  .basify-segments button:hover { color: ${Colors.white}; }
  .basify-segments-thumb, .basify-segments-active { position: absolute; inset: ${SEGMENT_PADDING}px; pointer-events: none; }
  .basify-segments-thumb::before { content: ""; position: absolute; inset: 0 var(--basify-right) 0 var(--basify-left); border-radius: ${SEGMENT_RADIUS}px; background: ${Colors.white}; }
  .basify-segments-active { display: grid; color: ${Colors.background}; clip-path: inset(0 var(--basify-right) 0 var(--basify-left) round ${SEGMENT_RADIUS}px); }

  .basify-number { box-sizing: border-box; flex: 0 0 auto; width: 76px; padding: 8px 10px; border: 1px solid ${Colors.border}; border-radius: ${CONTROL_RADIUS}px; background: ${Colors.background}; color: ${Colors.white}; font: inherit; font-size: 14px; font-weight: 500; }
  .basify-button { flex: 0 0 auto; padding: 9px 16px; border: 0; border-radius: ${CONTROL_RADIUS}px; background: ${Colors.border}; color: ${Colors.white}; font: inherit; font-size: 14px; font-weight: 500; cursor: pointer; transition: background-color 0.15s ease; }
  .basify-button:hover { background: ${Colors.controlHover}; }
  :is(.basify-toggle, .basify-segments button, .basify-number, .basify-button):focus-visible { ${FOCUS_RING} }
  ${REDUCED_MOTION} { .basify-toggle, .basify-toggle-thumb, .basify-segments { transition: none !important; } }
`,
);

export function Toggle({ label, value, disabled, onChange }) {
  injectControlStyles();
  return h(
    "button",
    {
      type: "button",
      role: "switch",
      className: "basify-toggle",
      "aria-checked": value,
      "aria-label": label,
      disabled,
      onClick: () => onChange(!value),
    },
    h("span", { className: "basify-toggle-thumb" }),
  );
}

// A switch with text. The labels are drawn twice, and the upper copy is cut to the shape of the thumb. Both use the
// same animated edges, so the text changes colour exactly where the thumb ends, even in the middle of a letter.
export function SegmentedControl({ label, value, options, disabled, onChange }) {
  injectControlStyles();
  const { useRef } = Spicetify.React;
  const index = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const last = useRef({ index, direction: "right" });
  if (last.current.index !== index) {
    last.current = { index, direction: index > last.current.index ? "right" : "left" };
  }
  const select = (nextIndex) => {
    if (!disabled && options[nextIndex]) onChange(options[nextIndex].value);
  };
  const step = 100 / options.length;

  return h(
    "div",
    {
      role: "radiogroup",
      "aria-label": label,
      className: `basify-segments moves-${last.current.direction}`,
      style: {
        gridTemplateColumns: `repeat(${options.length}, 1fr)`,
        "--basify-left": `${index * step}%`,
        "--basify-right": `${(options.length - 1 - index) * step}%`,
      },
      onKeyDown: (event) => {
        const move = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (!move) return;
        event.preventDefault();
        const nextIndex = (index + move + options.length) % options.length;
        select(nextIndex);
        event.currentTarget.querySelectorAll("button")[nextIndex].focus();
      },
    },
    h("span", { className: "basify-segments-thumb" }),
    options.map((option, optionIndex) =>
      h(
        "button",
        {
          key: option.value,
          type: "button",
          role: "radio",
          "aria-checked": optionIndex === index,
          tabIndex: optionIndex === index ? 0 : -1,
          disabled,
          onClick: () => select(optionIndex),
        },
        option.label,
      ),
    ),
    h(
      "div",
      {
        className: "basify-segments-active",
        "aria-hidden": true,
        style: { gridTemplateColumns: `repeat(${options.length}, 1fr)` },
      },
      options.map((option) => h("span", { key: option.value }, option.label)),
    ),
  );
}

export function NumberInput({ label, value, min, max, step = 1, disabled, onChange }) {
  injectControlStyles();
  const { useEffect, useState } = Spicetify.React;
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);

  const save = () => {
    const number = Number(text);
    const isValid = text.trim() !== "" && Number.isFinite(number);
    const nextValue = isValid ? Math.min(max, Math.max(min, number)) : value;
    setText(String(nextValue));
    if (nextValue !== value) onChange(nextValue);
  };

  return h("input", {
    className: "basify-number",
    type: "number",
    "aria-label": label,
    min,
    max,
    step,
    value: text,
    disabled,
    onChange: (event) => setText(event.target.value),
    onBlur: save,
    onKeyDown: (event) => {
      if (event.key === "Enter") event.currentTarget.blur();
    },
  });
}

export function Button({ children, onClick }) {
  injectControlStyles();
  return h("button", { type: "button", className: "basify-button", onClick }, children);
}
