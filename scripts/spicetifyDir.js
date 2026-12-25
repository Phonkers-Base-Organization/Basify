import { homedir } from "node:os";
import { join, resolve } from "node:path";

// Finds the Spicetify config folder on any machine. Set SPICETIFY_CONFIG to override it.
export function getSpicetifyDir() {
  if (process.env.SPICETIFY_CONFIG) return resolve(process.env.SPICETIFY_CONFIG);
  if (process.platform === "win32" && process.env.APPDATA) return join(process.env.APPDATA, "spicetify");
  return join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "spicetify");
}
