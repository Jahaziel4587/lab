"use client";

import Link from "next/link";
import { Boxes, Clock3, FolderKanban, Link2, Search, Users } from "lucide-react";
import { secondaryButtonClass } from "@/app/components/inventario/InventoryShell";
import { useAuth } from "@/src/Context/AuthContext";
import { canAccessCentral } from "@/lib/central/access";

const sections = [
  { id: "projects", label: "Proyectos y PMs", icon: FolderKanban },
  { id: "users", label: "Usuarios", icon: Users },
  { id: "records", label: "Buscar registros", icon: Search },
  { id: "hours", label: "Horas del proyecto", icon: Clock3 },
  { id: "central", label: "Central", icon: Boxes },
  { id: "monday", label: "Monday", icon: Link2 },
] as const;

export type OperationalTab = Exclude<typeof sections[number]["id"], "central" | "monday">;

export default function OperationalNav({ active, onSelect, disabled }: {
  active: typeof sections[number]["id"];
  onSelect?: (tab: OperationalTab) => void;
  disabled?: boolean;
}) {
  const { user } = useAuth();
  return <>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-3xl font-bold">Operacional</h1>
      <Link href="/" className={secondaryButtonClass}>← Volver</Link>
    </div>
    <nav aria-label="Secciones de Operacional" className="sticky top-16 z-20 flex w-full flex-nowrap gap-1 overflow-x-auto rounded-2xl border border-white/10 bg-[#0d1512] p-1 backdrop-blur-xl sm:top-20">
      {sections.filter(section => section.id !== "central" || canAccessCentral(user?.email)).map(({ id, label, icon: Icon }) => {
        const className = `inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-medium transition sm:px-4 sm:text-sm lg:flex-1 lg:justify-center ${active === id ? "bg-emerald-400/10 text-emerald-300" : "text-white/60 hover:bg-white/5 hover:text-white"}`;
        const content = <><Icon className="hidden sm:block" size={16} aria-hidden="true" />{label}</>;
        const current = active === id ? "page" : undefined;
        if (id !== "central" && id !== "monday" && onSelect) return <button key={id} type="button" disabled={disabled} className={className}
          aria-current={current} onClick={() => onSelect(id)}>{content}</button>;
        const href = (id === "central" || id === "monday") ? `/operacional/${id}` : `/operacional?tab=${id}`;
        return <Link key={id} href={href} className={className} aria-current={current}>{content}</Link>;
      })}
    </nav>
  </>;
}
