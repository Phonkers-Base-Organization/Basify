// Spicetify provides React, but only after Spotify has started.
export function h(...args) {
  return Spicetify.React.createElement(...args);
}

// The current value of something that changes, such as the settings. The component is drawn again after each change.
export function useLiveValue(emitter, read) {
  const { useEffect, useState } = Spicetify.React;
  const [value, setValue] = useState(read);
  useEffect(() => emitter.on(() => setValue(read())), []);
  return value;
}
