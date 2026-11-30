"use client";

import { useRef, useState } from "react";
import ScreensView from "@/app/app/screens/ScreensView";
import { screenPhotoError } from "@/lib/screens/photo-upload";

export default function ScreenUploadFixture() {
  const [media, setMedia] = useState<{ id: string; url: string; title: string; source: "upload" }[]>([]);
  const failedOnce = useRef(new Set<string>());

  return <ScreensView screens={[]} media={media} photoUploadAction={async (form) => {
    await new Promise((resolve) => setTimeout(resolve, 400));
    const id = String(form.get("uploadId"));
    const title = String(form.get("title"));
    const file = form.get("file");
    if (!(file instanceof File)) return { ok: false, error: "Missing photo." };
    const error = await screenPhotoError(file);
    if (error) return { ok: false, error };
    if (title === "Retry me" && !failedOnce.current.has(id)) {
      failedOnce.current.add(id);
      return { ok: false, error: "Sample connection failure. Retry this photo." };
    }
    const url = URL.createObjectURL(file);
    setMedia((current) => [...current, { id, url, title, source: "upload" }]);
    return { ok: true, id };
  }} />;
}
