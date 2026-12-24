import { getUriId, isUri } from "./uri.js";

const IMAGE_LABELS = ["large", "standard", "xlarge", "small"];

function toImageUrl(item) {
  const images = item.images?.length ? item.images : item.album?.images || [];
  const image = IMAGE_LABELS.map((label) => images.find((entry) => entry.label === label)).find(Boolean) || images[0];
  const uri = image?.url || item.metadata?.image_url;
  if (!uri) return null;
  return isUri(uri, "image") ? `https://i.scdn.co/image/${getUriId(uri)}` : uri;
}

// Spotify describes tracks in slightly different ways. This is the one format the rest of Basify uses.
export function toTrack(item) {
  if (!item?.uri) return null;
  const albumUri = item.album?.uri || item.metadata?.album_uri;
  return {
    uri: item.uri,
    uid: item.uid || null,
    id: getUriId(item.uri),
    name: item.name || item.metadata?.title || "",
    // Local files have no Spotify album, so there is no label to check.
    albumUri: isUri(albumUri, "album") ? albumUri : null,
    imageUrl: toImageUrl(item),
    // Recommendations that Spotify adds after the chosen artist, album or playlist ends.
    isAutoplay: item.provider === "autoplay",
    artists: (item.artists || [])
      .filter((artist) => isUri(artist.uri, "artist"))
      .map((artist) => ({ id: getUriId(artist.uri), name: artist.name || null })),
  };
}

export class SpotifyPlayer {
  static getCurrentTrack() {
    const item = Spicetify.Player.data?.item;
    if (!isUri(item?.uri, "track")) return null;
    // Playing the same track again gets a new ID.
    return { ...toTrack(item), playbackId: Spicetify.Player.data.playbackId };
  }

  static isCurrentTrack(uri) {
    return Spicetify.Player.data?.item?.uri === uri;
  }

  static isShuffled() {
    return Boolean(Spicetify.Player.data?.shuffle);
  }

  static getContextUri() {
    return Spicetify.Player.data?.context?.uri || null;
  }

  // False only while another device is playing through Spotify Connect.
  static isThisDevice() {
    const device = Spicetify.Platform.ConnectAPI?.state?.activeDevice;
    return !device || Boolean(device.isLocal);
  }

  static isPlayingHere() {
    return SpotifyPlayer.isThisDevice() && Spicetify.Player.isPlaying();
  }

  static pause() {
    Spicetify.Player.pause();
  }

  static resume() {
    if (!Spicetify.Player.isPlaying()) Spicetify.Player.play();
  }
}
