import { getInnerRadius } from "./corners.js";
import { injectStyles } from "./styles.js";

const CONTROL_RADIUS = getInnerRadius(12, 16);
const SEGMENT_PADDING = 3;
const SEGMENT_RADIUS = getInnerRadius(CONTROL_RADIUS, SEGMENT_PADDING);

// Both edges of a thumb travel the same way, but the back one starts later. In between the thumb is stretched.
const FRONT_EDGE = "0.2s cubic-bezier(0.3, 0, 0.3, 1)";
const BACK_EDGE = "0.2s cubic-bezier(0.3, 0, 0.3, 1) 0.055s";

export function Toggle({ label, value, disabled, onChange }) {
  injectControlStyles();
  return Spicetify.React.createElement(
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
    Spicetify.React.createElement("span", { className: "basify-toggle-thumb" }),
  );
}

// A switch with text. The labels are drawn twice, and the upper copy is cut to the shape of the thumb. Both use the
// same animated edges, so the text changes colour exactly where the thumb ends, even in the middle of a letter.
export function SegmentedControl({ label, value, options, disabled, onChange }) {
  injectControlStyles();
  const { createElement: h, useRef } = Spicetify.React;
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
  const { createElement: h, useEffect, useState } = Spicetify.React;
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
  return Spicetify.React.createElement("button", { type: "button", className: "basify-button", onClick }, children);
}

function injectControlStyles() {
  injectStyles(
    "basify-controls-style",
    `
    .basify-toggle { position: relative; flex: 0 0 auto; width: 44px; height: 24px; padding: 0; border: 0; border-radius: 12px; background: #4a4a4a; cursor: pointer; transition: background-color 0.255s ease; }
    .basify-toggle[aria-checked="true"] { background: #1ed760; }
    .basify-toggle-thumb { position: absolute; top: 3px; bottom: 3px; left: 3px; right: 23px; border-radius: 9px; background: #ffffff; transition: left ${FRONT_EDGE}, right ${BACK_EDGE}; }
    .basify-toggle[aria-checked="true"] .basify-toggle-thumb { left: 23px; right: 3px; transition: right ${FRONT_EDGE}, left ${BACK_EDGE}; }
    .basify-toggle:disabled { cursor: default; }

    @property --basify-left { syntax: "<percentage>"; inherits: true; initial-value: 0%; }
    @property --basify-right { syntax: "<percentage>"; inherits: true; initial-value: 0%; }
    .basify-segments { position: relative; display: grid; flex: 0 0 auto; padding: ${SEGMENT_PADDING}px; border-radius: ${CONTROL_RADIUS}px; background: #101010; font-size: 14px; font-weight: 500; line-height: 1.2; }
    .basify-segments.moves-right { transition: --basify-right ${FRONT_EDGE}, --basify-left ${BACK_EDGE}; }
    .basify-segments.moves-left { transition: --basify-left ${FRONT_EDGE}, --basify-right ${BACK_EDGE}; }
    .basify-segments button, .basify-segments-active span { padding: 7px 14px; border: 0; background: none; font: inherit; text-align: center; white-space: nowrap; }
    .basify-segments button { position: relative; border-radius: ${SEGMENT_RADIUS}px; color: #b3b3b3; cursor: pointer; }
    .basify-segments button:hover { color: #ffffff; }
    .basify-segments-thumb, .basify-segments-active { position: absolute; inset: ${SEGMENT_PADDING}px; pointer-events: none; }
    .basify-segments-thumb::before { content: ""; position: absolute; inset: 0 var(--basify-right) 0 var(--basify-left); border-radius: ${SEGMENT_RADIUS}px; background: #ffffff; }
    .basify-segments-active { display: grid; color: #101010; clip-path: inset(0 var(--basify-right) 0 var(--basify-left) round ${SEGMENT_RADIUS}px); }

    .basify-number { box-sizing: border-box; flex: 0 0 auto; width: 76px; padding: 8px 10px; border: 1px solid #424242; border-radius: ${CONTROL_RADIUS}px; background: #101010; color: #ffffff; font: inherit; font-size: 14px; font-weight: 500; }
    .basify-button { flex: 0 0 auto; padding: 9px 16px; border: 0; border-radius: ${CONTROL_RADIUS}px; background: #424242; color: #ffffff; font: inherit; font-size: 14px; font-weight: 500; cursor: pointer; transition: background-color 0.15s ease; }
    .basify-button:hover { background: #555555; }
    :is(.basify-toggle, .basify-segments button, .basify-number, .basify-button):focus-visible { outline: 2px solid #ffffff; outline-offset: 2px; }
    @media (prefers-reduced-motion: reduce) { .basify-toggle, .basify-toggle-thumb, .basify-segments { transition: none !important; } }
  `,
  );
}
