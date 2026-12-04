const EXTENSIONS = ["png", "jpg", "webp", "gif", "svg"] as const;

export type LogoExtension = (typeof EXTENSIONS)[number];

export function imageExtension(bytes: Uint8Array): LogoExtension | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return "png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpg";
  }
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38
  ) {
    return "gif";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "webp";
  }
  if (isSvg(bytes)) return "svg";
  return null;
}

export function logoProjectPath(id: string, extension: LogoExtension): string {
  return `app-logos/${id}.${extension}`;
}

export function logoExtensions(): readonly LogoExtension[] {
  return EXTENSIONS;
}

function isSvg(bytes: Uint8Array): boolean {
  const sample = new TextDecoder()
    .decode(bytes.subarray(0, Math.min(bytes.length, 400)))
    .trimStart()
    .toLowerCase();
  const looksSvg =
    sample.startsWith("<svg") || (sample.startsWith("<?xml") && sample.includes("<svg"));
  if (!looksSvg) return false;
  const text = new TextDecoder().decode(bytes).toLowerCase();
  return !text.includes("<script") && !text.includes("javascript:");
}
