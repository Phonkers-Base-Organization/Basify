// Spotify names everything with addresses such as "spotify:track:4uLU6hMCjMI75M1A2tKUQC".
export function createUri(type, id) {
  return `spotify:${type}:${id}`;
}

export function isUri(uri, type) {
  return typeof uri === "string" && uri.startsWith(createUri(type, ""));
}

export function getUriId(uri) {
  return uri.split(":")[2];
}
