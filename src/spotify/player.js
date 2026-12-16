const IMAGE_LABELS = ["large", "standard", "xlarge", "small"];

function toImageUrl(item) {
  const images = item.images?.length ? item.images : item.album?.images || [];
  const image = IMAGE_LABELS.map((label) => images.find((entry) => entry.label === label)).find(Boolean) || images[0];
  const uri = image?.url || item.metadata?.image_url;
  if (!uri) return null;
  return uri.startsWith("spotify:image:") ? `https://i.scdn.co/image/${uri.split(":")[2]}` : uri;
}

// Spotify describes tracks in slightly different ways. This is the one format the rest of Basify uses.
export function toTrack(item) {
  if (!item?.uri) return null;
  const albumUri = item.album?.uri || item.metadata?.album_uri;
  return {
    uri: item.uri,
    uid: item.uid || null,
    id: item.uri.split(":")[2],
    name: item.name || item.metadata?.title || "",
    // Local files have no Spotify album, so there is no label to check.
    albumUri: albumUri?.startsWith("spotify:album:") ? albumUri : null,
    imageUrl: toImageUrl(item),
    artists: (item.artists || [])
      .filter((artist) => artist.uri?.startsWith("spotify:artist:"))
      .map((artist) => ({ id: artist.uri.split(":")[2], name: artist.name || null })),
  };
}

export class SpotifyPlayer {
  static getCurrentTrack() {
    const item = Spicetify.Player.data?.item;
    return item?.uri?.startsWith("spotify:track:") ? toTrack(item) : null;
  }

  static isCurrentTrack(uri) {
    return Spicetify.Player.data?.item?.uri === uri;
  }

  static isPlayingHere() {
    const device = Spicetify.Platform.ConnectAPI?.state?.activeDevice;
    return Boolean(device?.isLocal && Spicetify.Player.isPlaying());
  }

  static next() {
    Spicetify.Player.next();
  }
}
