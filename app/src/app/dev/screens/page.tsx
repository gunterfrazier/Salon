import { notFound } from "next/navigation";
import ScreenUploadFixture from "./ScreenUploadFixture";

export default function DevScreens() {
  if (process.env.NODE_ENV === "production") notFound();
  return <ScreenUploadFixture />;
}
