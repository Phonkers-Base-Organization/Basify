import { Database } from "./database.js";

const STORE = "playlists";

// Results of earlier checks, by the unique ID every playlist entry has. They give a rating before anything is loaded
// and show which entries are new.
export class PlaylistStore {
  static async load(id) {
    const record = (await Database.getMany(STORE, [id])).get(id);
    return new Map(record?.uids.map((uid, index) => [uid, record.flags[index]]) || []);
  }

  static save(id, flagsByUid) {
    return Database.putMany(STORE, [{ id, uids: [...flagsByUid.keys()], flags: [...flagsByUid.values()] }]);
  }
}
