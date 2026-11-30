import { describe, expect, it } from "vitest";
import { SCREEN_PHOTO_LIMIT, screenPhotoError } from "./photo-upload";

describe("screen photo uploads", () => {
  it.each([
    ["image/jpeg", [255, 216, 255, 224]],
    ["image/png", [137, 80, 78, 71, 13, 10, 26, 10]],
    ["image/webp", Array.from("RIFF0000WEBP", (char) => char.charCodeAt(0))],
  ] as const)("checks the %s signature", async (type, header) => {
    expect(await screenPhotoError(new File([new Uint8Array(header)], "fixture", { type }))).toBeNull();
    expect(await screenPhotoError(new File(["not an image"], "fixture", { type }))).toMatch(/format/);
  });

  it("leaves room for multipart overhead and rejects unsupported types", async () => {
    expect(await screenPhotoError(new File([new Uint8Array(SCREEN_PHOTO_LIMIT + 1)], "large.jpg", { type: "image/jpeg" }))).toMatch(/3.5 MB/);
    expect(await screenPhotoError(new File(["GIF89a"], "picture.gif", { type: "image/gif" }))).toMatch(/JPG, PNG or WebP/);
  });
});
