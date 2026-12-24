const PREFIX = "[Basify]";

export const Log = {
  info: (...details) => console.info(PREFIX, ...details),
  warn: (...details) => console.warn(PREFIX, ...details),
  error: (...details) => console.error(PREFIX, ...details),
};
