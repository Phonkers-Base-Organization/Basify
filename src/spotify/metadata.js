import { chunk, forEachLimit, withTimeout } from "../utils/async.js";
import { Diagnostics } from "./diagnostics.js";
import { readFields, getField, getFields, toText, toSpotifyId } from "./protobuf.js";
import { createUri, getUriId } from "./uri.js";

// Numbers Spotify uses for the kind of information that is requested.
const ALBUM_INFO = 9;
const TRACK_INFO = 10;
const URIS_PER_REQUEST = 500;
const TIMEOUT_MS = 10000;

const ALBUM_PART = "Album labels (bulk)";
const ALBUM_FALLBACK_PART = "Album labels (one by one)";
const TRACK_PART = "Track details";

async function fetchInfo(uris, kind) {
  const api = Spicetify.Platform.PlaylistAPI?._metadataExtensionsAPI;
  if (typeof api?.fetch !== "function") throw new Error("Spotify's bulk request is missing");
  const answer = new Map();
  await forEachLimit(chunk(uris, URIS_PER_REQUEST), 3, async (part) => {
    const result = await withTimeout(api.fetch(...part.map((uri) => [uri, kind])), TIMEOUT_MS, "Bulk request");
    for (const uri of part) {
      const bytes = result?.[uri]?.[kind]?.value;
      if (bytes) answer.set(uri, bytes);
    }
  });
  return answer;
}

function decodeAlbum(bytes) {
  const fields = readFields(bytes);
  const label = toText(getField(fields, 5));
  const copyrights = getFields(fields, 13).map((copyright) => toText(getField(readFields(copyright), 2)));
  return [...new Set([label, ...copyrights].filter(Boolean))];
}

function decodeTrack(uri, bytes) {
  const fields = readFields(bytes);
  const album = getField(fields, 3);
  const albumId = album && getField(readFields(album), 1);
  return {
    uri,
    id: getUriId(uri),
    name: toText(getField(fields, 2)),
    albumUri: albumId ? createUri("album", toSpotifyId(albumId)) : null,
    imageUrl: null,
    artists: getFields(fields, 4).map((bytesOfArtist) => {
      const artist = readFields(bytesOfArtist);
      return { id: toSpotifyId(getField(artist, 1)), name: toText(getField(artist, 2)) };
    }),
  };
}

async function fetchAlbumTextsOneByOne(uri) {
  const definition = Spicetify.GraphQL.Definitions.getAlbum;
  if (!definition) throw new Error("Spotify's album request is missing");
  const response = await withTimeout(
    Spicetify.GraphQL.Request(definition, { uri, locale: "", offset: 0, limit: 1 }),
    TIMEOUT_MS,
    "Album request",
  );
  const album = response?.data?.albumUnion;
  if (!album || response.errors?.length) throw new Error("Album request returned no album");
  const copyrights = (album.copyright?.items || []).map((item) => item?.text);
  return [...new Set([album.label, ...copyrights].filter(Boolean))];
}

// Returns the label and copyright texts of each album. Albums that could not be loaded are left out.
export async function fetchAlbumTexts(albumUris) {
  const textsByUri = new Map();
  try {
    for (const [uri, bytes] of await fetchInfo(albumUris, ALBUM_INFO)) textsByUri.set(uri, decodeAlbum(bytes));
    if (albumUris.length && !textsByUri.size) throw new Error("Spotify returned no albums");
    Diagnostics.ok(ALBUM_PART);
  } catch (error) {
    Diagnostics.fail(ALBUM_PART, error);
  }

  const missing = albumUris.filter((uri) => !textsByUri.has(uri));
  await forEachLimit(missing, 5, async (uri) => {
    try {
      textsByUri.set(uri, await fetchAlbumTextsOneByOne(uri));
      Diagnostics.ok(ALBUM_FALLBACK_PART);
    } catch (error) {
      Diagnostics.fail(ALBUM_FALLBACK_PART, error);
    }
  });
  return textsByUri;
}

export async function fetchTracks(trackUris) {
  const tracks = new Map();
  try {
    for (const [uri, bytes] of await fetchInfo(trackUris, TRACK_INFO)) tracks.set(uri, decodeTrack(uri, bytes));
    if (trackUris.length && !tracks.size) throw new Error("Spotify returned no tracks");
    Diagnostics.ok(TRACK_PART);
  } catch (error) {
    Diagnostics.fail(TRACK_PART, error);
  }
  return tracks;
}
