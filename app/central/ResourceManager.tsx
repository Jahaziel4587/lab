"use client";

import { useEffect, useState } from "react";
import { TEAMS, type Team } from "@/lib/central/model";
import type { CentralProject, Member, Position, ResourcePlan } from "@/lib/central/resources";
import { opsRequest } from "@/lib/operacional/client";
import { buttonClass, Field, inputClass, panelClass, secondaryButtonClass } from "@/app/components/inventario/InventoryShell";

const path = "/api/central/resources";
const modes = ["Por proyecto", "Por equipo", "Por empleado"] as const;
type Mode = typeof modes[number];

export default function ResourceManager({ projects, initialCode, dirty, setDirty, saving, setSaving }: {
  projects: CentralProject[];
  initialCode: string;
  dirty: boolean;
  setDirty: (value: boolean) => void;
  saving: boolean;
  setSaving: (value: boolean) => void;
}) {
  const [data, setData] = useState<{ members: Member[]; plans: Record<string, ResourcePlan> } | null>(null);
  const [mode, setMode] = useState<Mode>("Por proyecto");
  const [code, setCode] = useState(initialCode);
  const [team, setTeam] = useState<Team>(TEAMS[0]);
  const [employee, setEmployee] = useState("");
  const [draft, setDraft] = useState<Position[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    void opsRequest(path).then(result => {
      if (active) setData({ ...result, members: (result.members as Member[]).sort((a, b) => a.name.localeCompare(b.name, "es")) });
    }).catch(error => { if (active) setError(error.message); });
    return () => { active = false; };
  }, []);

  function resetDraft() {
    if (dirty && !window.confirm("¿Descartar los cambios en los puestos?")) return false;
    setDraft(null);
    setDirty(false);
    setError("");
    setNotice("");
    return true;
  }

  if (!data) return <p role={error ? "alert" : "status"}>{error || "Cargando recursos…"}</p>;
  const current = data;
  const positions = draft ?? current.plans[code]?.positions ?? [];
  const membersById = new Map(current.members.map(member => [member.id, member]));

  function update(positions: Position[]) {
    setDraft(positions);
    setDirty(true);
    setNotice("");
  }

  async function save() {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const plan = await opsRequest(path, { code, version: current.plans[code]?.version ?? 0, positions });
      setData({ ...current, plans: { ...current.plans, [code]: plan } });
      setDraft(null);
      setDirty(false);
      setNotice("Puestos guardados.");
    } catch (error) {
      setError(error instanceof Error ? error.message : "No se pudieron guardar los puestos.");
    } finally {
      setSaving(false);
    }
  }

  const assignments = projects.flatMap(project => (current.plans[project.code]?.positions ?? [])
    .filter(position => position.userId).map(position => ({ ...position, project })));
  const visibleMembers = current.members.filter(member =>
    mode === "Por equipo" ? member.teams.includes(team) : member.id === employee,
  );

  return <section className={panelClass}>
    <h1 className="mb-4 text-2xl font-bold">Gestionar recursos</h1>
    <nav aria-label="Filtros de recursos" className="mb-4 flex flex-wrap gap-2">
      {modes.map(item => <button key={item} type="button" disabled={saving} aria-pressed={mode === item}
        className={item === mode ? buttonClass : secondaryButtonClass}
        onClick={() => { if (item !== mode && resetDraft()) setMode(item); }}>{item}</button>)}
    </nav>
    {error && <p role="alert" className="mb-3 text-red-300">{error}</p>}
    {notice && <p role="status" className="mb-3 text-emerald-200">{notice}</p>}
    {mode === "Por proyecto" ? <form onSubmit={event => { event.preventDefault(); void save(); }}>
      <fieldset disabled={saving} className="space-y-4">
        <div className="max-w-md">
          <Field label="Proyecto">
            <select className={inputClass} value={code} onChange={event => { if (resetDraft()) setCode(event.target.value); }}>
              <option value="">Selecciona un proyecto</option>
              {projects.map(project => <option key={project.code} value={project.code}>{project.code} · {project.name}</option>)}
            </select>
          </Field>
        </div>
        {code && <>
          <div className="grid gap-3 xl:grid-cols-2">
            {TEAMS.map(team => <section key={team} className="min-w-0 space-y-3 rounded-xl border border-white/10 p-3">
              <h2 className="font-semibold">{team}</h2>
              {positions.filter(position => position.team === team).map(position => {
                const eligible = current.members.filter(member => member.teams.includes(team));
                function change(patch: Partial<Position>) {
                  update(positions.map(value => value.id === position.id ? { ...value, ...patch } : value));
                }
                return <div key={position.id} className="grid items-end gap-2 rounded-lg bg-white/5 p-2 sm:grid-cols-[1fr_1fr_auto]">
                  <Field label="Puesto">
                    <input className={inputClass} maxLength={120} required value={position.title}
                      onChange={event => change({ title: event.target.value })} />
                  </Field>
                  <Field label="Representante">
                    <select className={inputClass} value={position.userId} onChange={event => change({ userId: event.target.value })}>
                      <option value="">Sin asignar</option>
                      {position.userId && !eligible.some(member => member.id === position.userId) &&
                        <option value={position.userId}>{membersById.get(position.userId)?.name ?? "Usuario anterior"} · Fuera del equipo</option>}
                      {eligible.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}
                    </select>
                  </Field>
                  <button type="button" className={secondaryButtonClass} aria-label={`Quitar puesto ${position.title || "nuevo"}`}
                    onClick={() => update(positions.filter(value => value.id !== position.id))}>Quitar</button>
                </div>;
              })}
              <button type="button" className={secondaryButtonClass} disabled={positions.length >= 150}
                onClick={() => update([...positions, { id: crypto.randomUUID(), title: "", userId: "", team }])}>Agregar puesto</button>
            </section>)}
          </div>
          <button type="submit" className={buttonClass} disabled={!dirty}>{saving ? "Guardando…" : "Guardar puestos"}</button>
        </>}
      </fieldset>
    </form> : <>
      <div className="mb-4 max-w-md">
        {mode === "Por equipo" ? <Field label="Equipo">
          <select className={inputClass} value={team} onChange={event => setTeam(event.target.value as Team)}>
            {TEAMS.map(team => <option key={team}>{team}</option>)}
          </select>
        </Field> : <Field label="Empleado">
          <select className={inputClass} value={employee} onChange={event => setEmployee(event.target.value)}>
            <option value="">Selecciona un empleado</option>
            {current.members.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}
          </select>
        </Field>}
      </div>
      {mode === "Por equipo" && !visibleMembers.length && <p className="text-white/65">Este equipo todavía no tiene integrantes asignados en Operacional.</p>}
      <div className="space-y-2">
        {visibleMembers.map(member => {
          const roles = assignments.filter(position => position.userId === member.id);
          return <section key={member.id} className="rounded-xl border border-white/10 p-3">
            <h2 className="font-semibold">{member.name} <span className="text-sm font-normal text-white/65">· {roles.length} {roles.length === 1 ? "puesto" : "puestos"}</span></h2>
            {roles.length > 0 ? <ul className="mt-2 space-y-1 text-sm text-white/75">
              {roles.map(role => <li key={`${role.project.code}-${role.id}`}>{role.project.code} · {role.project.name} — {role.title} · {role.team}</li>)}
            </ul> : <p className="mt-1 text-sm text-white/65">Sin puestos asignados.</p>}
          </section>;
        })}
      </div>
    </>}
  </section>;
}
