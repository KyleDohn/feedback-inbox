"use client";

import { useRouter } from "next/navigation";
import type { Role } from "@/access/role";
import { Select } from "@/ui/components/field";
import { useRole } from "./identity";

const LABELS: Record<Role, string> = { pm: "PM", sales: "Sales / support", customer: "Customer" };

export function RoleSwitcher() {
  const [role, setRole] = useRole();
  const router = useRouter();
  return (
    <label className="flex items-center gap-2 whitespace-nowrap text-md text-muted">
      Viewing as
      <Select
        value={role}
        onChange={(e) => {
          const next = e.target.value as Role;
          setRole(next);
          router.push(`/${next}`);
        }}
      >
        {(Object.keys(LABELS) as Role[]).map((r) => (
          <option key={r} value={r}>
            {LABELS[r]}
          </option>
        ))}
      </Select>
    </label>
  );
}
