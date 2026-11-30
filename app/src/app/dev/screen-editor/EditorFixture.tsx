"use client";

import { useState, type ComponentProps } from "react";
import ScreenEditor from "@/app/app/screens/[id]/ScreenEditor";
import { screenPhotoError } from "@/lib/screens/photo-upload";

export default function EditorFixture(props: ComponentProps<typeof ScreenEditor>) {
  const [media, setMedia] = useState(props.media);
  return <ScreenEditor {...props} media={media} uploadPhotoAction={async (form) => {
    const file = form.get("file");
    if (!(file instanceof File)) return { ok: false, error: "Missing photo." };
    const error = await screenPhotoError(file);
    if (error) return { ok: false, error };
    const id = String(form.get("uploadId"));
    const url = URL.createObjectURL(file);
    setMedia((current) => [{ id, url, title: String(form.get("title")), kind: "image" }, ...current]);
    return { ok: true, id };
  }} />;
}
