const BASE62 = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
const textDecoder = new TextDecoder();

// Reads the fields of a protobuf message as [fieldNumber, value] pairs. Values are numbers or bytes.
export function readFields(bytes) {
  const fields = [];
  let position = 0;
  const readVarint = () => {
    let value = 0;
    let factor = 1;
    let byte;
    do {
      if (position >= bytes.length) throw new Error("Unexpected end of data");
      byte = bytes[position++];
      value += (byte & 127) * factor;
      factor *= 128;
    } while (byte & 128);
    return value;
  };
  while (position < bytes.length) {
    const tag = readVarint();
    const field = Math.floor(tag / 8);
    const wireType = tag & 7;
    if (wireType === 0) {
      fields.push([field, readVarint()]);
    } else if (wireType === 2) {
      const length = readVarint();
      if (position + length > bytes.length) throw new Error("Unexpected end of data");
      fields.push([field, bytes.subarray(position, position + length)]);
      position += length;
    } else if (wireType === 1) {
      position += 8;
    } else if (wireType === 5) {
      position += 4;
    } else {
      throw new Error(`Unknown field type ${wireType}`);
    }
  }
  return fields;
}

export function getField(fields, number) {
  return fields.find(([field]) => field === number)?.[1];
}

export function getFields(fields, number) {
  return fields.filter(([field]) => field === number).map(([, value]) => value);
}

export function toText(bytes) {
  return bytes ? textDecoder.decode(bytes) : "";
}

// Spotify IDs are 16 bytes written as 22 base-62 characters.
export function toSpotifyId(bytes) {
  let number = 0n;
  for (const byte of bytes) number = number * 256n + BigInt(byte);
  let id = "";
  while (number > 0n) {
    id = BASE62[Number(number % 62n)] + id;
    number /= 62n;
  }
  return id.padStart(22, "0");
}
