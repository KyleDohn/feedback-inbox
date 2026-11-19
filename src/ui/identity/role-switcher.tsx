"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import type { Role } from "@/access/role";
import { Listbox } from "@/ui/components/listbox";
import { beginRoleSwitch, endRoleSwitch, useSelectedRole } from "./identity";

const OPTIONS: { value: Role; label: string }[] = [
  { value: "pm", label: "PM" },
  { value: "sales", label: "Sales / support" },
  { value: "customer", label: "Customer" },
];

export function RoleSwitcher() {
  const [role, setRole] = useSelectedRole();
  const router = useRouter();
  const pathname = usePathname();
  // A new page has rendered, so the switch is over.
  useEffect(() => endRoleSwitch(), [pathname]);
  return (
    <div className="flex items-center gap-2 whitespace-nowrap text-md text-muted">
      <span aria-hidden>Viewing as</span>
      <Listbox
        label="Viewing as"
        value={role}
        options={OPTIONS}
        inline
        className="text-ink"
        onChange={(next) => {
          if (next === role) return;
          const target = `/${next}`;
          if (target === pathname) return setRole(next);
          beginRoleSwitch(pathname, next);
          router.push(target);
        }}
      />
    </div>
  );
}
