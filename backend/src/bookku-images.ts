import { ApiError } from "./api-error.js";

const pngHeader = "89504e470d0a1a0a";
const pngChunks = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS"]);
const frameMarkers = new Set([0xc0, 0xc1, 0xc2]);
const maxSide = 2048;

function invalid(): never {
  throw new ApiError(400, "INVALID_IMAGE", "2MB 이하의 올바른 PNG 또는 JPEG 이미지를 사용해 주세요.");
}

function checkDimensions(width: number, height: number) {
  if (width < 1 || width > maxSide || height < 1 || height > maxSide) invalid();
}

function pngWithoutMetadata(input: Buffer) {
  if (input.toString("hex", 0, 8) !== pngHeader) invalid();
  const chunks = [input.subarray(0, 8)];
  let hasData = false;
  for (let start = 8; start + 12 <= input.length;) {
    const length = input.readUInt32BE(start);
    const end = start + 12 + length;
    if (end > input.length) invalid();
    const kind = input.toString("ascii", start + 4, start + 8);
    if (start === 8) {
      if (kind !== "IHDR" || length !== 13) invalid();
      checkDimensions(input.readUInt32BE(start + 8), input.readUInt32BE(start + 12));
    } else if (kind === "IHDR") invalid();
    if (kind === "IDAT") hasData = true;
    if (pngChunks.has(kind)) chunks.push(input.subarray(start, end));
    if (kind === "IEND") {
      if (!hasData || length !== 0 || end !== input.length) invalid();
      return Buffer.concat(chunks);
    }
    start = end;
  }
  return invalid();
}

function jpegWithoutMetadata(input: Buffer) {
  if (input.readUInt16BE(0) !== 0xffd8) invalid();
  const parts = [input.subarray(0, 2)];
  let offset = 2;
  let hasFrame = false;
  let hasScan = false;
  while (offset < input.length) {
    const start = offset;
    if (input[offset++] !== 0xff) invalid();
    while (input[offset] === 0xff) offset++;
    const marker = input[offset++];
    if (marker === 0xd9 && hasScan && hasFrame) return Buffer.concat([...parts, input.subarray(start, offset)]);
    if (marker === undefined || marker === 0 || marker === 0xd8 || offset + 2 > input.length) invalid();
    const length = input.readUInt16BE(offset);
    const end = offset + length;
    if (length < 2 || end > input.length) invalid();
    if (frameMarkers.has(marker)) {
      if (length < 8 || hasFrame) invalid();
      checkDimensions(input.readUInt16BE(offset + 5), input.readUInt16BE(offset + 3));
      hasFrame = true;
    }
    if (marker === 0xda) {
      if (!hasFrame) invalid();
      hasScan = true;
      let next = end;
      while (next < input.length) {
        if (input[next] === 0xff) {
          let following = next + 1;
          while (input[following] === 0xff) following++;
          if (input[following] !== 0 && !(input[following] >= 0xd0 && input[following] <= 0xd7)) break;
          next = following;
        }
        next++;
      }
      parts.push(input.subarray(start, next));
      offset = next;
    } else {
      // Discard APP segments and comments, including EXIF, GPS and embedded thumbnails.
      if (!(marker >= 0xe0 && marker <= 0xef) && marker !== 0xfe) parts.push(input.subarray(start, end));
      offset = end;
    }
  }
  return invalid();
}

export function decodeBookkuImage(attachment: string) {
  const match = /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/]+={0,2})$/.exec(attachment);
  if (!match) invalid();
  const [, mime, data] = match;
  const bytes = Buffer.from(data, "base64");
  if (bytes.length < 8 || bytes.length > 2_097_152) invalid();
  return { mime, bytes: mime === "image/png" ? pngWithoutMetadata(bytes) : jpegWithoutMetadata(bytes) };
}
