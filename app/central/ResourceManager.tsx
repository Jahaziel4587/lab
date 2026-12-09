"use client";

import { useEffect, useState } from "react";
import { TEAMS, type Team } from "@/lib/central/model";
import { positionOptions, workForRole, type OwnedWork, type CentralProject, type Member, type Position, type ResourcePlan } from "@/lib/central/resources";
import InventoryDialog from "@/app/components/inventario/InventoryDialog";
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
  const [data, setData] = useState<{ members: Member[]; plans: Record<string, ResourcePlan>; work: OwnedWork[]; deliverablesByProject: Record<string, string[]> } | null>(null);
  const [mode, setMode] = useState<Mode>("Por proyecto");
  const [code, setCode] = useState(initialCode);
  const [team, setTeam] = useState<Team>(TEAMS[0]);
  const [employee, setEmployee] = useState("");
  const [picker, setPicker] = useState<"new" | Position | null>(null);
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

  const included = new Map(Object.entries(current.deliverablesByProject).map(([code, ids]) => [code, new Set(ids)]));
  function workFor(project: string, title: string) {
    return workForRole(current.work, title, included.get(project));
  }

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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Puestos del proyecto <span className="text-sm text-white/60">· {positions.length}</span></h2>
            <button type="button" className={secondaryButtonClass} disabled={positions.length >= 150}
              onClick={() => setPicker("new")}>Agregar puesto</button>
          </div>
          {positions.length === 0 && <p className="rounded-xl border border-dashed border-white/15 p-4 text-sm text-white/65">Este proyecto todavía no tiene puestos definidos.</p>}
          <div className="grid gap-3 xl:grid-cols-2">
            {positions.map(position => {
              const eligible = current.members.filter(member => !position.team || member.teams.some(team => team === position.team));
              function change(patch: Partial<Position>) {
                update(positions.map(value => value.id === position.id ? { ...value, ...patch } : value));
              }
              return <section key={position.id} className="min-w-0 space-y-3 rounded-xl border border-white/10 bg-white/[0.035] p-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="min-w-0 break-words font-semibold">
                    <button type="button" className="text-left hover:text-emerald-200 hover:underline"
                      aria-label={`Cambiar puesto ${position.title}`} onClick={() => setPicker(position)}>{position.title}</button>
                  </h3>
                  <button type="button" className={secondaryButtonClass} aria-label={`Quitar puesto ${position.title}`}
                    onClick={() => update(positions.filter(value => value.id !== position.id))}>Quitar</button>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Field label="Equipo (opcional)">
                    <select className={inputClass} value={position.team} onChange={event => {
                      const team = event.target.value as Position["team"];
                      const keep = !team || membersById.get(position.userId)?.teams.includes(team);
                      change({ team, userId: keep ? position.userId : "" });
                    }}>
                      <option value="">Sin equipo específico</option>
                      {TEAMS.map(team => <option key={team}>{team}</option>)}
                    </select>
                  </Field>
                  <Field label="Representante">
                    <select className={inputClass} value={position.userId} onChange={event => change({ userId: event.target.value })}>
                      <option value="">Sin asignar</option>
                      {position.userId && !eligible.some(member => member.id === position.userId) &&
                        <option value={position.userId}>{membersById.get(position.userId)?.name ?? "Usuario anterior"} · Fuera del equipo</option>}
                      {eligible.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}
                    </select>
                  </Field>
                </div>
                <PositionWork work={workFor(code, position.title)} />
              </section>;
            })}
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
              {roles.map(role => <li key={`${role.project.code}-${role.id}`} className="rounded-lg bg-white/5 p-2">
                {role.project.code} · {role.project.name} — {role.title}{role.team && ` · ${role.team}`}
                <PositionWork work={workFor(role.project.code, role.title)} />
              </li>)}
            </ul> : <p className="mt-1 text-sm text-white/65">Sin puestos asignados.</p>}
          </section>;
        })}
      </div>
    </>}
    {picker && <PositionPicker currentTitle={picker === "new" ? undefined : picker.title} onClose={() => setPicker(null)} onPick={(title, team = "") => {
      update(picker === "new"
        ? [...positions, { id: crypto.randomUUID(), title, team, userId: "" }]
        : positions.map(position => position.id === picker.id ? { ...position, title } : position));
      setPicker(null);
    }} />}
  </section>;
}


function PositionPicker({ currentTitle, onPick, onClose }: {
  currentTitle?: string;
  onPick: (title: string, team?: Team | "") => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [custom, setCustom] = useState(false);
  const title = query.trim();
  const matches = positionOptions.filter(option => option.title.toLowerCase().includes(title.toLowerCase()));
  const heading = currentTitle ? "Cambiar puesto" : "Agregar puesto";
  return <InventoryDialog title={heading} label="Central" onClose={onClose}>
    <div className="space-y-3">
      <h2 className="text-xl font-semibold">{heading}</h2>
      <Field label={custom ? "Nombre del puesto" : "Buscar puesto"}>
        <input autoFocus className={inputClass} value={query} maxLength={120}
          onChange={event => setQuery(event.target.value)} />
      </Field>
      {custom ? <div className="flex justify-end gap-2">
        <button type="button" className={secondaryButtonClass} onClick={() => setCustom(false)}>Volver al catálogo</button>
        <button type="button" className={buttonClass} disabled={!title} onClick={() => onPick(title)}>{currentTitle ? "Usar este nombre" : "Agregar puesto"}</button>
      </div> : <>
        <ul className="max-h-[48vh] space-y-1 overflow-y-auto">
          {matches.map(option => <li key={option.title}>
            <button type="button" className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-left hover:border-emerald-300/40"
              onClick={() => onPick(option.title, option.team)}>{option.title}</button>
          </li>)}
        </ul>
        {!matches.length && <p className="text-sm text-white/65">No hay coincidencias.</p>}
        <button type="button" className={secondaryButtonClass} onClick={() => { if (!query && currentTitle) setQuery(currentTitle); setCustom(true); }}>Agregar otro puesto</button>
      </>}
    </div>
  </InventoryDialog>;
}


function PositionWork({ work }: { work: OwnedWork[] }) {
  if (!work.length) return null;
  return <details className="text-sm text-white/70">
    <summary className="cursor-pointer py-1 text-emerald-200">{work.length} {work.length === 1 ? "tarea a cargo" : "tareas a cargo"}</summary>
    <ul className="space-y-1 pl-4">
      {work.map(item => <li key={item.id} className="list-disc">
        {item.deliverable} · {item.activity}{item.subtask && ` › ${item.subtask}`}
      </li>)}
    </ul>
  </details>;
}
