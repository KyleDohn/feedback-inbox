import Link from "next/link";
import type { ReactNode } from "react";
import { RoleSwitcher } from "@/ui/identity/role-switcher";
import { ThemeToggle } from "@/ui/theme/theme-toggle";

/** The header bar (name, role switcher, theme) and the page column every view sits in. */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="border-b border-rule bg-surface">
        <div className="mx-auto flex max-w-page flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link href="/" className="text-base font-semibold text-ink no-underline">
            Feedback Inbox
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <RoleSwitcher />
            <ThemeToggle />
          </div>
        </div>
      </header>
      <main className="mx-auto flex max-w-page flex-col gap-7 px-4 pt-6 pb-12">{children}</main>
    </>
  );
}
