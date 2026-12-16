export function getCurrentPage() {
  const [, type, id, ...rest] = (Spicetify.Platform.History.location?.pathname || "").split("/");
  return { type: type || "home", id: id || null, isMainPage: rest.filter(Boolean).length === 0 };
}

export function onNavigate(listener) {
  Spicetify.Platform.History.listen(() => listener(getCurrentPage()));
}

export function openPage(path) {
  Spicetify.Platform.History.push(path);
}
