const SCREEN_MARGIN = 8;

// Returns a function that adds the styles to the page the first time it's called.
export function defineStyles(name, css) {
  const id = `basify-${name}-style`;
  return () => {
    if (document.getElementById(id)) return;
    const style = document.createElement("style");
    style.id = id;
    style.textContent = css;
    document.head.appendChild(style);
  };
}

export function createElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

export function createButton(className, text, onClick) {
  const button = createElement("button", className, text);
  button.type = "button";
  button.addEventListener("click", onClick);
  return button;
}

// Left position for an element of this width, centred on `anchor` without leaving the screen.
export function centerOn(anchor, width) {
  const left = anchor.left + anchor.width / 2 - width / 2;
  return Math.max(SCREEN_MARGIN, Math.min(left, innerWidth - width - SCREEN_MARGIN));
}
