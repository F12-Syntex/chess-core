import { Suspense } from "react";
import { GamesScreen } from "@/features/games/games-screen";

export default function Page() {
  return <Suspense><GamesScreen /></Suspense>;
}
