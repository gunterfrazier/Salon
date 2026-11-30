// Keep multipart and Server Action metadata below Next.js’s 4 MiB request limit.
export const SCREEN_PHOTO_LIMIT = 3.5 * 1024 * 1024;
export const SCREEN_PHOTO_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;
export const SCREEN_PHOTO_ACCEPT = Object.keys(SCREEN_PHOTO_TYPES).join(",");

export function screenPhotoExtension(type: string) {
  return Object.hasOwn(SCREEN_PHOTO_TYPES, type) ? SCREEN_PHOTO_TYPES[type as keyof typeof SCREEN_PHOTO_TYPES] : null;
}

export async function screenPhotoError(file: File): Promise<string | null> {
  const extension = screenPhotoExtension(file.type);
  if (!extension) return "Use a JPG, PNG or WebP picture.";
  if (file.size > SCREEN_PHOTO_LIMIT) return "The prepared picture is larger than 3.5 MB. Try a smaller image.";
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const valid = extension === "jpg" ? header[0] === 255 && header[1] === 216 && header[2] === 255
    : extension === "png" ? [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => header[index] === byte)
      : String.fromCharCode(...header.slice(0, 4)) === "RIFF" && String.fromCharCode(...header.slice(8, 12)) === "WEBP";
  return valid ? null : "The file doesn't match its image format. Export it again and retry.";
}
