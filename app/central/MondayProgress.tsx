"use client";

import InventoryDialog from "@/app/components/inventario/InventoryDialog";
import { PHASES } from "@/lib/central/model";
import type { ProgressGroup, ProgressTask } from "@/lib/central/monday-progress";

const colors = ["accent-emerald-400", "accent-sky-400", "accent-violet-400", "accent-amber-400", "accent-rose-400"];

export function ProgressBar({ tasks, color = colors[0], label }: { tasks: ProgressTask[]; color?: string; label: string }) {
  const done = tasks.filter(task => task.done).length;
  return <div className="min-w-24 space-y-1">
    <div className="flex justify-between gap-2 text-xs text-white/75"><span>{label}</span><span>{done}/{tasks.length}</span></div>
    {tasks.length > 0 && <progress aria-label={label} className={`block h-2 w-full ${color}`} value={done} max={tasks.length} />}
  </div>;
}

export default function MondayProgress({ title, groups, onClose }: { title: string; groups: ProgressGroup[]; onClose: () => void }) {
  const all = groups.flatMap(group => group.tasks);
  const unconfirmed = all.filter(task => !task.confirmed).length;
  return <InventoryDialog wide title={title} label="Avance de Monday" onClose={onClose}>
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">{title}</h2>
      <ProgressBar tasks={all} label="Proyecto completo" />
      {!!unconfirmed && <p className="text-sm text-white/65">{unconfirmed} tareas todavía no tienen un estado confirmado en Monday.</p>}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-separate border-spacing-1 text-left text-sm">
          <thead><tr><th scope="col" className="p-2">Entregable</th><th scope="col" className="p-2">Avance por equipo</th><th scope="col" className="p-2">Dependencias</th></tr></thead>
          <tbody>{groups.map(group => {
            const teams = [...new Set(group.tasks.flatMap(task => task.teams))];
            return <tr key={group.id}>
              <th scope="row" className="w-1/3 rounded-lg bg-white/5 p-2 align-top">
                {group.name}<span className="block text-xs font-normal text-white/55">{PHASES[group.phase - 1]}</span>
                {!!group.tasks.length && <details className="mt-1 text-xs font-normal text-white/70">
                  <summary className="cursor-pointer text-emerald-200">Ver tareas y responsables</summary>
                  <ul className="mt-2 space-y-1">
                    {group.tasks.map(task => <li key={task.key} className="break-words">
                      {task.name} · {task.done ? "Completa" : task.confirmed ? "Pendiente" : "Por confirmar"}{task.owner && ` · ${task.owner}`}
                    </li>)}
                  </ul>
                </details>}
              </th>
              <td className="w-1/3 space-y-2 rounded-lg bg-white/5 p-2 align-top">
                {teams.length ? teams.map((team, index) => <ProgressBar key={team} label={team}
                  tasks={group.tasks.filter(task => task.teams.includes(team))} color={colors[index % colors.length]} />) : "Sin tareas"}
              </td>
              <td className="w-1/3 rounded-lg bg-white/5 p-2 align-top">
                {group.dependsOn.length ? <ul className="space-y-1">{group.dependsOn.map((dependency, index) =>
                  <li key={index} className={dependency.pending ? "text-amber-200" : "text-white/70"}>
                    {dependency.name} · {dependency.type}{dependency.pending ? " · Por completar" : ""}{dependency.pending && dependency.owners.length > 0 && ` · ${dependency.owners.join("; ")}`}
                  </li>)}</ul> : "—"}
              </td>
            </tr>;
          })}</tbody>
        </table>
      </div>
    </div>
  </InventoryDialog>;
}
