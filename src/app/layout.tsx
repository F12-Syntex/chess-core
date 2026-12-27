import type { Metadata } from "next";
import "./globals.css";
import { AppShell } from "@/ui/shell/app-shell";

export const metadata: Metadata = { title: "Chess Core", description: "Learn to see the board." };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <body><AppShell>{children}</AppShell></body>
    </html>
  );
}
