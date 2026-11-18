"use client";

import { useRouter } from "next/navigation";
import type { Role } from "@/access/role";
import { Listbox } from "@/ui/components/listbox";
import { useRole } from "./identity";

const OPTIONS: { value: Role; label: string }[] = [
  { value: "pm", label: "PM" },
  { value: "sales", label: "Sales / support" },
  { value: "customer", label: "Customer" },
];

export function RoleSwitcher() {
  const [role, setRole] = useRole();
  const router = useRouter();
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
          setRole(next);
          router.push(`/${next}`);
        }}
      />
    </div>
  );
}
