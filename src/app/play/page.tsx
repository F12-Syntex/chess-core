import { Suspense } from "react";
import { PlayScreen } from "@/features/play/play-screen";

export default function Page() {
  return <Suspense><PlayScreen /></Suspense>;
}
