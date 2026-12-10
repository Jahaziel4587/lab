"use client";

import { ArrowUpRight, CornerDownRight, Plus, Search, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useAuth } from "@/src/Context/AuthContext";
import { canAccessCentral } from "@/lib/central/access";
import { DEPENDENCY_TYPES, PHASES, TEAMS, type Catalog, type Deliverable, type OwnedTask, type Task, type Team } from "@/lib/central/model";
import { positionOptions, roleKey } from "@/lib/central/resources";
import { opsRequest } from "@/lib/operacional/client";
import OperationalNav from "@/app/components/operacional/OperationalNav";
import InventoryDialog from "@/app/components/inventario/InventoryDialog";
import { buttonClass, Field, inputClass, panelClass, secondaryButtonClass } from "@/app/components/inventario/InventoryShell";

const endpoint = "/api/central/catalog";
const removeClass = "min-h-9 rounded-md border border-white/15 px-2 text-sm hover:bg-white/10 disabled:opacity-30";

function newTask(): Task {
  return { id: crypto.randomUUID(), name: "" };
}

export default function OperationalCentral() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!canAccessCentral(user?.email)) return <p className="p-8 text-white">Tu cuenta no tiene acceso a Central.</p>;
  return <CatalogEditor key={user?.uid} />;
}

function CatalogEditor() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [editing, setEditing] = useState<Deliverable | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [phaseFilter, setPhaseFilter] = useState("");
  const [teamFilter, setTeamFilter] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void opsRequest(endpoint).then(data => {
      if (active) setCatalog(data);
    }).catch(error => {
      if (active) setError(error.message);
    });
    return () => { active = false; };
  }, []);

  const items = catalog?.items ?? [];
  const search = query.trim().toLocaleLowerCase("es");
  const visible = items.filter(item =>
    (!phaseFilter || item.phase === Number(phaseFilter)) &&
    (!teamFilter || item.team === teamFilter || item.collaborators?.some(team => team === teamFilter)) &&
    (!search || [item.name, ...item.activities.flatMap(activity => [activity.name, ...activity.subtasks.map(task => task.name)])]
      .some(name => name.toLocaleLowerCase("es").includes(search))),
  );
  const original = items.find(item => item.id === editing?.id);
  const modalDirty = editing !== null && editing !== original;

  function open(item: Deliverable) {
    setError("");
    setEditing(item);
  }

  function close() {
    if (saving || (modalDirty && !window.confirm("¿Cerrar sin guardar los cambios del entregable?"))) return;
    setError("");
    setEditing(null);
  }

  function saveDeliverable() {
    if (!editing) return;
    void save(original ? items.map(item => item.id === editing.id ? editing : item) : [...items, editing]);
  }

  function removeDeliverable() {
    if (!editing || !window.confirm("¿Quitar este entregable, sus actividades y las relaciones que apuntan a él?")) return;
    const remaining = items.filter(item => item.id !== editing.id).map(item => {
      return { ...item, dependencies: item.dependencies?.filter(value => value.deliverableId !== editing.id) ?? [] };
    });
    void save(remaining);
  }

  async function save(nextItems: Deliverable[]) {
    if (!catalog) return;
    const incomplete = nextItems.find(item => !item.name.trim() || item.activities.some(
      activity => !activity.name.trim() || activity.subtasks.some(subtask => !subtask.name.trim()),
    ));
    if (incomplete) {
      setError("Completa los nombres del entregable y de sus actividades y subactividades.");
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      setCatalog(await opsRequest(endpoint, { ...catalog, items: nextItems }));
      setEditing(null);
      setNotice("Catálogo guardado.");
    } catch (error) {
      setError(error instanceof Error ? error.message : "No se pudo guardar el catálogo.");
    } finally {
      setSaving(false);
    }
  }

  return <main className="mx-auto max-w-7xl space-y-5 px-4 py-8 text-white sm:px-8">
    <OperationalNav active="central" />
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-2xl font-bold">Catálogo de entregables</h2>
        <p className="mt-1 text-sm text-white/65">Entregables, actividades y subactividades de Central.</p>
      </div>
      {catalog && <button type="button" className={buttonClass} disabled={saving || items.length >= 200} onClick={() => {
        open({ ...newTask(), team: TEAMS[0], phase: 1, activities: [] });
      }}><Plus size={16} aria-hidden="true" /> Agregar entregable</button>}
    </div>
    {error && !editing && <p role="alert" className="text-red-300">{error}</p>}
    {notice && <p role="status" className="text-emerald-300">{notice}</p>}
    {!catalog && !error && <p role="status">Cargando catálogo…</p>}
    {catalog && <>
      <div className={`${panelClass} grid gap-3 sm:grid-cols-[2fr_1fr_1fr]`}>
        <Field label="Buscar">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/50" size={16} aria-hidden="true" />
            <input type="search" className={`${inputClass} pl-9`} value={query} onChange={event => setQuery(event.target.value)}
              placeholder="Entregable, actividad o subactividad" />
          </div>
        </Field>
        <Field label="Fase">
          <select className={inputClass} value={phaseFilter} onChange={event => setPhaseFilter(event.target.value)}>
            <option value="">Todas las fases</option>
            {PHASES.map((phase, index) => <option key={phase} value={index + 1}>{phase}</option>)}
          </select>
        </Field>
        <Field label="Equipo">
          <select className={inputClass} value={teamFilter} onChange={event => setTeamFilter(event.target.value)}>
            <option value="">Todos los equipos</option>
            {TEAMS.map(team => <option key={team}>{team}</option>)}
          </select>
        </Field>
      </div>
      {!visible.length && <p className="rounded-xl border border-dashed border-white/15 p-4 text-sm text-white/65">No hay entregables que coincidan con la búsqueda.</p>}
      {PHASES.map((phase, index) => {
        const group = visible.filter(item => item.phase === index + 1);
        if (!group.length) return null;
        return <section key={phase} className="space-y-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            {phase}<span className="rounded-full bg-emerald-400/10 px-2 py-0.5 text-xs text-emerald-200">{group.length}</span>
          </h2>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {group.map(item => <button key={item.id} type="button" disabled={saving} aria-haspopup="dialog"
              className="group flex min-w-0 items-start justify-between gap-2 rounded-xl border border-white/10 bg-white/5 p-3 text-left transition hover:border-emerald-300/45 hover:bg-emerald-400/5 focus-visible:outline-emerald-300"
              onClick={() => open(item)}>
              <span className="min-w-0 space-y-1">
                <span className="block break-words font-medium">{item.name}</span>
                <span className="block break-words text-xs text-emerald-200/80">{[item.team, ...(item.collaborators ?? [])].join(", ")}</span>
                <span className="block text-xs text-white/60">
                  {item.activities.length} {item.activities.length === 1 ? "actividad" : "actividades"}
                  {!!item.dependencies?.length && ` · ${item.dependencies.length} ${item.dependencies.length === 1 ? "dependencia" : "dependencias"}`}
                </span>
              </span>
              <ArrowUpRight className="shrink-0 text-white/50 group-hover:text-emerald-200" size={16} aria-hidden="true" />
            </button>)}
          </div>
        </section>;
      })}
    </>}
    {editing && <InventoryDialog wide label="Central" title={original ? "Editar entregable" : "Agregar entregable"} onClose={close}>
      <form onSubmit={event => { event.preventDefault(); saveDeliverable(); }}>
        <fieldset disabled={saving} className="min-w-0 space-y-4">
          <h2 className="text-lg font-semibold">{original ? "Editar entregable" : "Agregar entregable"}</h2>
          <DeliverableEditor item={editing} alternatives={items.filter(item => item.id !== editing.id)} onChange={setEditing} />
          {error && <p role="alert" className="text-red-300">{error}</p>}
          <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t border-white/15 bg-[#0d1512] py-3">
            {original && <button type="button" className={`${secondaryButtonClass} mr-auto`} onClick={removeDeliverable}>Quitar entregable</button>}
            <button type="button" className={secondaryButtonClass} onClick={close}>Cancelar</button>
            <button type="submit" className={buttonClass} disabled={!modalDirty}>{saving ? "Guardando…" : "Guardar entregable"}</button>
          </div>
        </fieldset>
      </form>
    </InventoryDialog>}
  </main>;
}

function DeliverableEditor({ item, alternatives, onChange }: {
  item: Deliverable;
  onChange: (item: Deliverable) => void;
  alternatives: Deliverable[];
}) {
  const [newRow, setNewRow] = useState("");
  const collaborators = item.collaborators ?? [];
  const dependencies = item.dependencies ?? [];
  const available = alternatives.filter(value => !dependencies.some(dependency => dependency.deliverableId === value.id));
  return <div className="space-y-4">
    <div className="grid gap-3 md:grid-cols-[2fr_1fr_1fr]">
      <Field label="Nombre">
        <input autoFocus required className={inputClass} maxLength={160} value={item.name} onChange={event => onChange({ ...item, name: event.target.value })} />
      </Field>
      <Field label="Fase habitual">
        <select className={inputClass} value={item.phase} onChange={event => onChange({ ...item, phase: Number(event.target.value) })}>
          {PHASES.map((phase, index) => <option key={phase} value={index + 1}>{phase}</option>)}
        </select>
      </Field>
      <Field label="Equipo principal">
        <select className={inputClass} value={item.team} onChange={event => {
          const team = event.target.value as Team;
          onChange({ ...item, team, collaborators: collaborators.map(value => value === team ? item.team : value) });
        }}>
          {TEAMS.map(team => <option key={team}>{team}</option>)}
        </select>
      </Field>
    </div>
    <fieldset className="space-y-2">
      <legend className="font-semibold">Equipos colaboradores</legend>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {TEAMS.filter(team => team !== item.team).map(team => <label key={team} className="flex items-center gap-2 rounded-lg bg-white/5 p-2 text-sm">
          <input type="checkbox" checked={collaborators.includes(team)} onChange={event => {
            const next = event.target.checked ? [...collaborators, team] : collaborators.filter(value => value !== team);
            onChange({ ...item, collaborators: next });
          }} />
          {team}
        </label>)}
      </div>
    </fieldset>
    <div className="space-y-2">
      <h3 className="font-semibold">Dependencias</h3>
      {dependencies.map(dependency => {
        const name = alternatives.find(value => value.id === dependency.deliverableId)?.name ?? dependency.deliverableId;
        return <div className="flex flex-wrap items-end gap-2 rounded-lg bg-white/5 p-2" key={dependency.deliverableId}>
          <p className="min-w-32 flex-1 self-center break-words text-sm">{name}</p>
          <Field label={`Tipo de relación con ${name}`}>
            <select className={inputClass} value={dependency.type} onChange={event => {
              const type = DEPENDENCY_TYPES.find(value => value === event.target.value);
              if (type) onChange({
                ...item, dependencies: dependencies.map(value => value === dependency ? { ...value, type } : value),
              });
            }}>
              {DEPENDENCY_TYPES.map(type => <option key={type}>{type}</option>)}
            </select>
          </Field>
          <button type="button" className={removeClass} aria-label={`Quitar dependencia con ${name}`}
            onClick={() => onChange({ ...item, dependencies: dependencies.filter(value => value !== dependency) })}>Quitar</button>
        </div>;
      })}
      <Field label="Agregar entregable de referencia">
        <select className={inputClass} value="" disabled={!available.length} onChange={event => {
          const deliverableId = event.target.value;
          if (deliverableId) onChange({ ...item, dependencies: [...dependencies, { deliverableId, type: "Finish-To-Start" }] });
        }}>
          <option value="">{available.length ? "Selecciona un entregable" : "Sin otros entregables disponibles"}</option>
          {available.map(value => <option key={value.id} value={value.id}>{value.name}</option>)}
        </select>
      </Field>
      <p className="text-xs text-white/60">Cada relación va del entregable de referencia al que estás editando.</p>
    </div>
    <section aria-labelledby="deliverable-activities" className="overflow-hidden rounded-xl border border-white/10">
      <div className="flex items-center gap-2 bg-emerald-400/10 px-3 py-2.5">
        <h3 id="deliverable-activities" className="font-semibold text-emerald-100">Actividades</h3>
        <span className="text-xs text-emerald-100/70">{item.activities.length}</span>
      </div>
      <div aria-hidden="true" className={`hidden border-b border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-white/60 md:grid ${taskColumns}`}>
        <span>Nombre</span><span>Puestos responsables</span><span>Acciones</span>
      </div>
      <datalist id="central-owner-positions">
        {positionOptions.map(option => <option key={option.title} value={option.title} />)}
      </datalist>
      {item.activities.map((activity, index) => {
        function update(patch: Partial<typeof activity>) {
          onChange({ ...item, activities: item.activities.map(value => value.id === activity.id ? { ...value, ...patch } : value) });
        }
        const label = `Actividad ${index + 1}`;
        return <div key={activity.id} className="border-b border-white/10 last:border-b-0">
          <TaskRow task={activity} label={label} focus={newRow === activity.id} onChange={update}
            onRemove={() => {
              if (activity.subtasks.length && !window.confirm("¿Quitar la actividad y sus subactividades?")) return;
              onChange({ ...item, activities: item.activities.filter(value => value.id !== activity.id) });
            }}
            onAddSubtask={() => {
              const task = newTask();
              update({ subtasks: [...activity.subtasks, task] });
              setNewRow(task.id);
            }}
            subtaskLimit={activity.subtasks.length >= 100} />
          {activity.subtasks.map((subtask, subIndex) =>
            <TaskRow key={subtask.id} task={subtask} label={`Subactividad ${index + 1}.${subIndex + 1}`}
              focus={newRow === subtask.id} nested onChange={patch => update({
                subtasks: activity.subtasks.map(value => value.id === subtask.id ? { ...value, ...patch } : value),
              })}
              onRemove={() => update({ subtasks: activity.subtasks.filter(value => value.id !== subtask.id) })} />)}
        </div>;
      })}
      <button type="button" className="flex w-full items-center gap-2 border-t border-white/10 px-3 py-3 text-left text-sm text-emerald-200 hover:bg-emerald-400/10 disabled:opacity-50"
        disabled={item.activities.length >= 100} onClick={() => {
          const task = newTask();
          onChange({ ...item, activities: [...item.activities, { ...task, subtasks: [] }] });
          setNewRow(task.id);
        }}><Plus size={16} aria-hidden="true" /> Agregar actividad</button>
    </section>
  </div>;
}

const taskColumns = "md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_9.5rem] md:gap-x-4";

function TaskRow({ task, label, focus, nested, onChange, onRemove, onAddSubtask, subtaskLimit }: {
  task: OwnedTask;
  label: string;
  focus: boolean;
  nested?: boolean;
  onChange: (patch: Partial<OwnedTask>) => void;
  onRemove: () => void;
  onAddSubtask?: () => void;
  subtaskLimit?: boolean;
}) {
  return <div className={`grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 px-3 py-2 ${taskColumns} ${nested ? "border-t border-white/5 bg-black/15" : "bg-white/[0.025]"}`}>
    <div className={`col-start-1 row-start-1 flex min-w-0 items-center gap-2 ${nested ? "pl-3 md:pl-7" : ""}`}>
      {nested && <CornerDownRight size={15} className="shrink-0 text-emerald-200/50" aria-hidden="true" />}
      <input aria-label={label} autoFocus={focus} className={`${inputClass} min-w-0`} maxLength={160}
        placeholder={nested ? "Nombre de la subactividad" : "Nombre de la actividad"} value={task.name}
        onChange={event => onChange({ name: event.target.value })} />
    </div>
    <div className={`col-span-2 col-start-1 row-start-2 md:col-span-1 md:col-start-2 md:row-start-1 ${nested ? "pl-8 md:pl-0" : ""}`}>
      <OwnerRoles id={task.id} roles={task.ownerRoles} onChange={ownerRoles => onChange({ ownerRoles })} />
    </div>
    <div className="col-start-2 row-start-1 flex flex-wrap items-center justify-end gap-1 md:col-start-3 md:justify-start">
      {onAddSubtask && <button type="button" className={removeClass} title="Agregar subactividad"
        aria-label={`Agregar subactividad a ${task.name || label}`} disabled={subtaskLimit} onClick={onAddSubtask}>
        <span className="inline-flex items-center gap-1"><Plus size={14} aria-hidden="true" /><span className="hidden sm:inline">Subactividad</span></span>
      </button>}
      <button type="button" className={`${removeClass} inline-grid place-items-center`} aria-label={`Quitar ${label.toLowerCase()}`} title="Quitar" onClick={onRemove}>
        <X size={15} aria-hidden="true" />
      </button>
    </div>
  </div>;
}

function OwnerRoles({ id, roles = [], onChange }: { id: string; roles?: string[]; onChange: (roles: string[]) => void }) {
  const [title, setTitle] = useState("");
  const [open, setOpen] = useState(false);
  const candidate = title.trim().replace(/\s+/g, " ");
  const canAdd = !!candidate && roles.length < 50 && !roles.some(role => roleKey(role) === roleKey(candidate));
  function add() {
    if (!canAdd) return;
    onChange([...roles, candidate]);
    setTitle("");
  }
  return <div className="space-y-2">
    {roles.length > 0 && <div className="flex flex-wrap gap-1.5">
      {roles.map(role => <button key={roleKey(role)} type="button" aria-label={`Quitar puesto responsable ${role}`}
        className="rounded-full border border-emerald-300/25 bg-emerald-400/10 px-2.5 py-1 text-xs text-emerald-100"
        onClick={() => onChange(roles.filter(value => value !== role))}>{role} ×</button>)}
    </div>}
    {!open ? <button className="inline-flex min-h-8 items-center gap-1 rounded px-1 text-xs text-emerald-200 hover:bg-white/10"
      type="button" onClick={() => setOpen(true)}><Plus size={14} aria-hidden="true" /> Agregar responsable</button> : <div className="flex items-end gap-1.5">
      <div className="min-w-0 flex-1">
        <Field label="Puestos responsables">
          <input autoFocus className={inputClass} list="central-owner-positions" id={`owner-${id}`} value={title} maxLength={120}
            placeholder="Buscar o escribir un puesto" onChange={event => setTitle(event.target.value)}
            onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); add(); } }} />
        </Field>
      </div>
      <button type="button" className={secondaryButtonClass} disabled={!canAdd} onClick={add}>Agregar</button>
      <button type="button" title="Cerrar selector" aria-label="Cerrar selector de responsables" className={`${removeClass} inline-grid place-items-center`}
        onClick={() => setOpen(false)}><X size={14} aria-hidden="true" /></button>
    </div>}
  </div>;
}
