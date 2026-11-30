import { shrinkImage } from "../ui/resize";
import { SCREEN_PHOTO_LIMIT, screenPhotoExtension } from "./photo-upload";

export async function prepareScreenPhoto(file: File) {
  if (file.type && !screenPhotoExtension(file.type)) throw new Error("Use a JPG, PNG or WebP picture.");
  let photo: File;
  try {
    photo = await shrinkImage(file, 1920, 0.88);
    if (photo.size > SCREEN_PHOTO_LIMIT) photo = await shrinkImage(file, 1440, 0.8);
  } catch {
    throw new Error("Couldn't open this picture. Export it again or choose a replacement.");
  }
  if (photo.size > SCREEN_PHOTO_LIMIT) throw new Error("The prepared picture is larger than 3.5 MB. Choose a smaller image.");
  return photo;
}
