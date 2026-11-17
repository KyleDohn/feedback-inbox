import type { Metadata } from "next";
import type { ReactNode } from "react";
import { RoleSwitcher } from "@/ui/role-switcher";

export const metadata: Metadata = { title: "Feedback Inbox" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: "0 auto", maxWidth: 860, padding: 16 }}>
        <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16 }}>
          <strong>Feedback Inbox</strong>
          <RoleSwitcher />
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
