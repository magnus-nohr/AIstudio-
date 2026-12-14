export interface ParsedTrackMeta {
  artist: string;
  title: string;
}

/**
 * Parses common local MP3 filenames such as:
 * "01 - a-ha - Take On Me.mp3" -> { artist: "a-ha", title: "Take On Me" }
 * "Queen - Bohemian Rhapsody (Remastered).mp3" -> { artist: "Queen", title: "Bohemian Rhapsody (Remastered)" }
 * "Take_On_Me.mp3" -> { artist: "Ukjent artist", title: "Take On Me" }
 */
export function parseFilenameToTrack(filename: string): ParsedTrackMeta {
  const withoutExt = filename.replace(/\.(mp3|m4a|wav|ogg|flac|aac|webm)$/i, '').trim();
  const normalizedSpaces = withoutExt.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();

  // Strip leading track index like "01 - ", "01. ", "1) "
  const withoutTrackNum = normalizedSpaces.replace(/^\d{1,3}\s*[-.)]\s*/, '').trim();

  const dashParts = withoutTrackNum.split(/\s+-\s+/);
  if (dashParts.length >= 2) {
    const artist = dashParts[0].trim();
    const title = dashParts.slice(1).join(' - ').trim();
    if (artist && title) {
      return { artist, title };
    }
  }

  return {
    artist: 'Ukjent artist',
    title: withoutTrackNum || 'Ukjent låt',
  };
}

/**
 * Reads basic ID3v2 (TIT2, TPE1) or ID3v1 tags from a raw audio ArrayBuffer in the browser.
 * Falls back gracefully if no ID3 header is present.
 */
export function extractId3FromBuffer(buffer: ArrayBuffer): Partial<ParsedTrackMeta> {
  const bytes = new Uint8Array(buffer);
  const result: Partial<ParsedTrackMeta> = {};

  // Check ID3v2 header ("ID3")
  if (bytes.length > 10 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    const version = bytes[3];
    const tagSize =
      ((bytes[6] & 0x7f) << 21) |
      ((bytes[7] & 0x7f) << 14) |
      ((bytes[8] & 0x7f) << 7) |
      (bytes[9] & 0x7f);

    const limit = Math.min(bytes.length, 10 + tagSize);
    let offset = 10;

    // Skip extended header if bit 6 is set
    if ((bytes[5] & 0x40) !== 0 && offset + 4 <= limit) {
      const extSize =
        (bytes[offset] << 24) |
        (bytes[offset + 1] << 16) |
        (bytes[offset + 2] << 8) |
        bytes[offset + 3];
      offset += Math.max(4, extSize);
    }

    while (offset + 10 <= limit && (version === 3 || version === 4)) {
      const frameId = String.fromCharCode(
        bytes[offset],
        bytes[offset + 1],
        bytes[offset + 2],
        bytes[offset + 3]
      );
      if (!/^[A-Z0-9]{4}$/.test(frameId)) break;

      const frameSize =
        version === 4
          ? ((bytes[offset + 4] & 0x7f) << 21) |
            ((bytes[offset + 5] & 0x7f) << 14) |
            ((bytes[offset + 6] & 0x7f) << 7) |
            (bytes[offset + 7] & 0x7f)
          : (bytes[offset + 4] << 24) |
            (bytes[offset + 5] << 16) |
            (bytes[offset + 6] << 8) |
            bytes[offset + 7];

      offset += 10;
      if (frameSize <= 0 || offset + frameSize > limit) break;

      if (frameId === 'TIT2' || frameId === 'TPE1') {
        const encoding = bytes[offset];
        const payload = bytes.slice(offset + 1, offset + frameSize);
        const text = decodeId3Text(encoding, payload).replace(/\0/g, '').trim();
        if (text) {
          if (frameId === 'TIT2') result.title = text;
          if (frameId === 'TPE1') result.artist = text;
        }
      }

      offset += frameSize;
    }

    if (result.title || result.artist) {
      return result;
    }
  }

  // Fallback: Check ID3v1 at last 128 bytes ("TAG")
  if (bytes.length >= 128) {
    const start = bytes.length - 128;
    if (bytes[start] === 0x54 && bytes[start + 1] === 0x41 && bytes[start + 2] === 0x47) {
      const decoder = new TextDecoder('latin1');
      const title = decoder.decode(bytes.slice(start + 3, start + 33)).replace(/\0/g, '').trim();
      const artist = decoder.decode(bytes.slice(start + 33, start + 63)).replace(/\0/g, '').trim();
      if (title) result.title = title;
      if (artist) result.artist = artist;
    }
  }

  return result;
}

function decodeId3Text(encoding: number, payload: Uint8Array): string {
  try {
    if (encoding === 1 || encoding === 2) {
      const isLittleEndian = payload.length >= 2 && payload[0] === 0xff && payload[1] === 0xfe;
      const isBigEndian = payload.length >= 2 && payload[0] === 0xfe && payload[1] === 0xff;
      const slice = isLittleEndian || isBigEndian ? payload.slice(2) : payload;
      const label = isBigEndian || encoding === 2 ? 'utf-16be' : 'utf-16le';
      return new TextDecoder(label).decode(slice);
    }
    if (encoding === 3) {
      return new TextDecoder('utf-8').decode(payload);
    }
    return new TextDecoder('latin1').decode(payload);
  } catch {
    return '';
  }
}
