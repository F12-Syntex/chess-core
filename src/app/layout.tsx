import type { Metadata } from "next";
import "./globals.css";
import { Background } from "@/features/background/background";
import { AppShell } from "@/ui/shell/app-shell";

export const metadata: Metadata = { title: "Chess Core", description: "Learn to see the board." };

/** Sets the theme before the first paint. */
const PAINT = `try{var t=localStorage.getItem("theme")||"system";document.documentElement.dataset.theme=t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches)?"dark":"light"}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: PAINT }} /></head>
      <body><AppShell>{children}</AppShell><Background /></body>
    </html>
  );
}
