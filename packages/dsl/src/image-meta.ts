export interface ImageDimensions {
  width: number;
  height: number;
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset]! << 24) |
      (bytes[offset + 1]! << 16) |
      (bytes[offset + 2]! << 8) |
      bytes[offset + 3]!) >>>
    0
  );
}

function readUint24LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset]! | (bytes[offset + 1]! << 8) | (bytes[offset + 2]! << 16);
}

function matchAscii(bytes: Uint8Array, offset: number, text: string): boolean {
  if (bytes.length < offset + text.length) return false;
  for (let i = 0; i < text.length; i += 1) {
    if (bytes[offset + i] !== text.charCodeAt(i)) return false;
  }
  return true;
}

/**
 * Читає розміри PNG/WebP із сигнатури файлу без декодування зображення.
 * Повертає null для непідтриманих або пошкоджених даних.
 */
export function parseImageDimensions(
  bytes: Uint8Array
): ImageDimensions | null {
  if (bytes.length >= 24 && matchAscii(bytes, 0, "\x89PNG\r\n\x1a\n")) {
    const width = readUint32BE(bytes, 16);
    const height = readUint32BE(bytes, 20);
    return width > 0 && height > 0 ? { width, height } : null;
  }

  if (bytes.length >= 30 && matchAscii(bytes, 0, "RIFF") && matchAscii(bytes, 8, "WEBP")) {
    const chunk = String.fromCharCode(
      bytes[12]!,
      bytes[13]!,
      bytes[14]!,
      bytes[15]!
    );

    if (chunk === "VP8X" && bytes.length >= 30) {
      const width = 1 + readUint24LE(bytes, 24);
      const height = 1 + readUint24LE(bytes, 27);
      return width > 0 && height > 0 ? { width, height } : null;
    }

    if (chunk === "VP8 " && bytes.length >= 30) {
      if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) {
        return null;
      }
      const width = (bytes[26]! | (bytes[27]! << 8)) & 0x3fff;
      const height = (bytes[28]! | (bytes[29]! << 8)) & 0x3fff;
      return width > 0 && height > 0 ? { width, height } : null;
    }

    if (chunk === "VP8L" && bytes.length >= 25) {
      if (bytes[20] !== 0x2f) return null;
      const bits =
        (bytes[21]! | (bytes[22]! << 8) | (bytes[23]! << 16) | (bytes[24]! << 24)) >>>
        0;
      const width = 1 + (bits & 0x3fff);
      const height = 1 + ((bits >>> 14) & 0x3fff);
      return width > 0 && height > 0 ? { width, height } : null;
    }
  }

  return null;
}

export function isFullCanvasImageRatio(bytes: Uint8Array): boolean {
  const dimensions = parseImageDimensions(bytes);
  if (!dimensions) return false;
  return Math.abs(dimensions.width / dimensions.height - 2 / 3) < 0.01;
}
