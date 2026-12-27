import { Suspense } from "react";
import { ReviewScreen } from "@/features/games/review-screen";

export default function Page() {
  return <Suspense><ReviewScreen /></Suspense>;
}
