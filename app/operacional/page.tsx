"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "@/src/firebase/firebaseConfig";
import { TEAMS, type Team } from "@/lib/central/model";
import { canOperate, PROCESSES, type Project } from "@/lib/operacional/catalog";
import { opsRequest } from "@/lib/operacional/client";
import OperationalNav, { type OperationalTab } from "@/app/components/operacional/OperationalNav";
import TimeReport from "@/app/components/operacional/TimeReport";
import RecordSearch from "@/app/components/operacional/RecordSearch";
import InventoryDialog from "@/app/components/inventario/InventoryDialog";
import { Field, inputClass, buttonClass, panelClass, secondaryButtonClass } from "@/app/components/inventario/InventoryShell";

type User = {
  id: string;
  email: string;
  name: string;
  role: string;
  warehouseSites: string[];
  isWarehouseHead: boolean;
  isDesigner: boolean;
  isQualityManager: boolean;
  processOwnerOf: string[];
  pmProjects: string[];
  centralTeams: Team[];
  version: number;
};

function toggle<T>(values: T[], value: T, checked: boolean) {
  return checked ? [...values, value] : values.filter(item => item !== value);
}

export default function Page() {
  return <Suspense fallback={<p className="p-8 text-white">Cargando…</p>}><Operational /></Suspense>;
}

function Operational() {
  const requested = useSearchParams().get("tab");
  const initialTab = requested === "users" || requested === "records" || requested === "hours" ? requested : "projects";
  const [tab, setTab] = useState<OperationalTab>(initialTab);
  const [access, setAccess] = useState<boolean | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [project, setProject] = useState<Project | null>(null);
  const [selected, setSelected] = useState<User | null>(null);
  const [pmIds, setPmIds] = useState<string[]>([]);
  const [projectDirty, setProjectDirty] = useState(false);
  const [userDirty, setUserDirty] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");

  async function reload() {
    const data = await opsRequest("/api/operacional");
    setProjects(data.projects);
    setUsers(data.users);
  }

  useEffect(() => onAuthStateChanged(auth, user => {
    const allowed = canOperate(user?.email);
    setAccess(allowed);
    if (allowed) void reload().catch(error => setError(error.message));
    else {
      setProjects([]);
      setUsers([]);
      setProject(null);
      setSelected(null);
    }
  }), []);

  function openProject(value: Project) {
    setError("");
    setNotice("");
    setProjectDirty(false);
    setPmIds(value.label ? users.filter(user => user.pmProjects.includes(value.label)).map(user => user.id) : []);
    setProject(value);
  }

  function changeProject(project: Project) {
    setProject(project);
    setProjectDirty(true);
  }

  function closeProject() {
    if (busy || (projectDirty && !window.confirm("¿Cerrar sin guardar los cambios del proyecto?"))) return;
    setProject(null);
    setError("");
  }

  function closeUser() {
    if (busy || (userDirty && !window.confirm("¿Cerrar sin guardar los cambios del usuario?"))) return;
    setSelected(null);
    setError("");
  }

  async function save(body: unknown) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await opsRequest("/api/operacional", body);
      setProject(null);
      setSelected(null);
      setNotice("Cambios guardados.");
      await reload();
    } catch (error) {
      setError(error instanceof Error ? error.message : "No se pudieron guardar los cambios.");
    } finally {
      setBusy(false);
    }
  }

  if (access === null) return <p className="p-8 text-white">Cargando…</p>;
  if (!access) return <p className="p-8 text-white">Esta cuenta no tiene acceso a Operacional.</p>;
  const query = search.trim().toLowerCase();
  const projectTitle = project?.label ? "Editar proyecto" : "Nuevo proyecto";

  return <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 text-white sm:px-8">
    <OperationalNav active={tab} disabled={busy} onSelect={next => {
      if (next === tab) return;
      setTab(next);
      setSearch("");
      setError("");
      setNotice("");
    }} />
    {error && !project && !selected && <p role="alert" className="text-red-300">{error}</p>}
    {notice && <p role="status" className="text-emerald-300">{notice}</p>}
    {tab === "hours" ? <TimeReport /> : tab === "records" ? <RecordSearch /> : tab === "projects" ?
      <section className={`${panelClass} space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Proyectos y PMs</h2>
          <button type="button" className={buttonClass} disabled={busy} onClick={() => openProject({
            code: "", name: "", label: "", image: "/Bioana.jpeg", active: true, version: 0,
          })}>Nuevo proyecto</button>
        </div>
        <input type="search" aria-label="Buscar proyecto" className={inputClass} placeholder="Buscar por código o nombre"
          value={search} onChange={event => setSearch(event.target.value)} />
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {projects.filter(item => `${item.code} ${item.name}`.toLowerCase().includes(query)).map(item =>
            <button key={item.code} type="button" aria-haspopup="dialog" disabled={busy}
              className="min-w-0 break-words rounded-xl border border-white/10 bg-white/5 p-3 text-left hover:border-emerald-300/40"
              onClick={() => openProject(item)}>
              <span className="block font-medium">{item.code} · {item.name}</span>
              <span className="mt-1 block text-xs text-white/65">
                {item.active ? "Activo" : "Inactivo"} · {users.filter(user => user.pmProjects.includes(item.label)).length} PMs
              </span>
            </button>)}
        </div>
      </section> :
      <section className={`${panelClass} space-y-4`}>
        <h2 className="text-lg font-semibold">Usuarios registrados</h2>
        <input type="search" className={inputClass} aria-label="Buscar usuario o correo" placeholder="Buscar usuario o correo"
          value={search} onChange={event => setSearch(event.target.value)} />
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {users.filter(user => `${user.name} ${user.email}`.toLowerCase().includes(query)).map(user =>
            <button key={user.id} type="button" aria-haspopup="dialog" disabled={busy}
              className="min-w-0 break-words rounded-xl border border-white/10 bg-white/5 p-3 text-left hover:border-emerald-300/40"
              onClick={() => { setError(""); setNotice(""); setUserDirty(false); setSelected(user); }}>
              <span className="block font-medium">{user.name || user.email}</span>
              <span className="mt-1 block text-xs text-white/65">{user.email} · {user.role}</span>
            </button>)}
        </div>
      </section>}
    {selected && <InventoryDialog title="Editar usuario" label="Operacional" onClose={closeUser}>
      <UserForm user={selected} error={error} dirty={userDirty} busy={busy} onClose={closeUser}
        onChange={user => { setSelected(user); setUserDirty(true); }}
        onSave={() => void save({ action: "user", ...selected })} />
    </InventoryDialog>}
    {project && <InventoryDialog title={projectTitle} label="Operacional" onClose={closeProject}>
      <form onSubmit={event => { event.preventDefault(); void save({ action: "project", ...project, pmIds }); }}>
        <fieldset disabled={busy} className="space-y-4">
          <h2 className="text-xl font-semibold">{projectTitle}</h2>
          <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
            <Field label="Número de proyecto"><input className={inputClass} value={project.code} disabled={!!project.label} required
              placeholder="001" onChange={event => changeProject({ ...project, code: event.target.value })} /></Field>
            <Field label="Nombre"><input className={inputClass} value={project.name} required maxLength={100}
              onChange={event => changeProject({ ...project, name: event.target.value })} /></Field>
          </div>
          <label className="flex gap-2"><input type="checkbox" checked={project.active}
            onChange={event => changeProject({ ...project, active: event.target.checked })} />Disponible para nuevos pedidos</label>
          <fieldset>
            <legend className="mb-2 font-medium">Project managers</legend>
            <div className="max-h-64 space-y-2 overflow-auto">
              {users.map(user => <label key={user.id} className="flex gap-2 rounded-lg bg-white/5 p-2 text-sm">
                <input type="checkbox" checked={pmIds.includes(user.id)} onChange={event => {
                  setPmIds(toggle(pmIds, user.id, event.target.checked));
                  setProjectDirty(true);
                }} />
                <span>{user.name || user.email}<small className="block text-white/65">{user.email}</small></span>
              </label>)}
            </div>
          </fieldset>
          {error && <p role="alert" className="text-red-300">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className={secondaryButtonClass} onClick={closeProject}>Cancelar</button>
            <button type="submit" className={buttonClass} disabled={!projectDirty}>{busy ? "Guardando…" : "Guardar proyecto"}</button>
          </div>
        </fieldset>
      </form>
    </InventoryDialog>}
  </main>;
}

function UserForm({ user, onChange, onSave, onClose, busy, dirty, error }: {
  user: User;
  onChange: (user: User) => void;
  onSave: () => void;
  onClose: () => void;
  dirty: boolean;
  error: string;
  busy: boolean;
}) {
  const categories = [
    ["isDesigner", "Diseñador"],
    ["isQualityManager", "Quality Manager"],
    ["isWarehouseHead", "Jefe de almacén (eliminar lotes vacíos en KIV)"],
  ] as const;
  return <form onSubmit={event => { event.preventDefault(); onSave(); }}>
    <fieldset disabled={busy} className="space-y-4">
      <h2 className="text-lg font-semibold">{user.name || user.email}</h2>
      <p className="text-sm text-white/55">{user.email} · {user.role} (solo lectura)</p>
      {categories.map(([key, label]) => <label className="flex gap-2" key={key}>
        <input type="checkbox" checked={user[key]} onChange={event => onChange({ ...user, [key]: event.target.checked })} />{label}
      </label>)}
      <fieldset><legend className="mb-2 font-medium">Almacenista</legend>
        {["B1", "B2"].map(site => <label key={site} className="mb-2 flex gap-2">
          <input type="checkbox" checked={user.warehouseSites.includes(site)} onChange={event => onChange({
            ...user, warehouseSites: toggle(user.warehouseSites, site, event.target.checked),
          })} />Almacén {site}
        </label>)}
      </fieldset>
      <fieldset><legend className="mb-2 font-medium">Encargado de proceso</legend>
        {PROCESSES.map(process => <label key={process} className="mb-2 flex gap-2">
          <input type="checkbox" checked={user.processOwnerOf.includes(process)} onChange={event => onChange({
            ...user, processOwnerOf: toggle(user.processOwnerOf, process, event.target.checked),
          })} />{process}
        </label>)}
      </fieldset>
      <fieldset><legend className="mb-2 font-medium">Equipos de Central</legend>
        {TEAMS.map(team => <label key={team} className="mb-2 flex gap-2">
          <input type="checkbox" checked={user.centralTeams.includes(team)} onChange={event => onChange({
            ...user, centralTeams: toggle(user.centralTeams, team, event.target.checked),
          })} />{team}
        </label>)}
      </fieldset>
      <p className="text-xs text-white/55">PM de {user.pmProjects.join(", ") || "ningún proyecto"}. Gestiona las asignaciones en Proyectos y PMs.</p>
      {error && <p role="alert" className="text-red-300">{error}</p>}
      <div className="sticky bottom-0 flex justify-end gap-2 border-t border-white/15 bg-[#0d1512] py-3">
        <button type="button" className={secondaryButtonClass} onClick={onClose}>Cancelar</button>
        <button type="submit" className={buttonClass} disabled={!dirty}>{busy ? "Guardando…" : "Guardar categorías"}</button>
      </div>
    </fieldset>
  </form>;
}
