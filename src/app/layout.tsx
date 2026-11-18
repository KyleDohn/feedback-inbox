import type { Metadata } from "next";
import { IBM_Plex_Sans, IBM_Plex_Serif } from "next/font/google";
import type { ReactNode } from "react";
import { AppShell } from "@/ui/components/app-shell";
import { ToastProvider } from "@/ui/components/toast";
import { themeScript } from "@/ui/theme/theme";
import "./globals.css";

// Self-hosted at build time: browsers never call Google.
const sans = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "600"], variable: "--font-plex-sans" });
const serif = IBM_Plex_Serif({ subsets: ["latin"], weight: ["400"], style: ["normal", "italic"], variable: "--font-plex-serif" });

export const metadata: Metadata = { title: "Feedback Inbox" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // themeScript sets data-theme before hydration, so the attribute differs from the server's.
    <html lang="en" className={`${sans.variable} ${serif.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <ToastProvider>
          <AppShell>{children}</AppShell>
        </ToastProvider>
      </body>
    </html>
  );
}
