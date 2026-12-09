"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/src/Context/AuthContext";
import { canAccessCentral } from "@/lib/central/access";
import { DEPENDENCY_TYPES, PHASES, TEAMS, type Catalog, type Deliverable, type Task, type Team } from "@/lib/central/model";
import { opsRequest } from "@/lib/operacional/client";
import InventoryDialog from "@/app/components/inventario/InventoryDialog";
import { buttonClass, Field, inputClass, panelClass, secondaryButtonClass } from "@/app/components/inventario/InventoryShell";

const endpoint = "/api/central/catalog";
const orderClass = "min-h-9 rounded-md border border-white/15 px-2 text-sm hover:bg-white/10 disabled:opacity-30";

function newTask(): Task {
  return { id: crypto.randomUUID(), name: "" };
}

function reorder<T>(items: T[], index: number, delta: number): T[] {
  const next = [...items];
  const to = index + delta;
  if (to >= 0 && to < next.length) [next[index], next[to]] = [next[to], next[index]];
  return next;
}

function OrderButtons({ index, length, name, onMove }: {
  index: number;
  length: number;
  name: string;
  onMove: (delta: number) => void;
}) {
  return <div className="flex shrink-0 gap-1">
    <button type="button" className={orderClass} aria-label={`Subir ${name}`} disabled={index === 0} onClick={() => onMove(-1)}>↑</button>
    <button type="button" className={orderClass} aria-label={`Bajar ${name}`} disabled={index === length - 1} onClick={() => onMove(1)}>↓</button>
  </div>;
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
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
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
      if (item.dependency?.deliverableId !== editing.id) return item;
      const { dependency, ...unlinked } = item;
      return unlinked;
    });
    void save(remaining);
  }

  function updateItems(items: Deliverable[]) {
    setCatalog(current => current ? { ...current, items } : current);
    setDirty(true);
    setNotice("");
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
      setDirty(false);
      setNotice("Catálogo guardado.");
    } catch (error) {
      setError(error instanceof Error ? error.message : "No se pudo guardar el catálogo.");
    } finally {
      setSaving(false);
    }
  }

  return <main className="mx-auto max-w-7xl space-y-5 px-4 py-8 text-white sm:px-8">
    <Link className={secondaryButtonClass} href="/operacional">← Operacional</Link>
    <div>
      <h1 className="text-3xl font-bold">Central</h1>
      <p className="mt-1 text-white/65">Catálogo predeterminado de entregables, actividades y subactividades.</p>
    </div>
    {error && !editing && <p role="alert" className="text-red-300">{error}</p>}
    {notice && <p role="status" className="text-emerald-300">{notice}</p>}
    {!catalog && !error && <p role="status">Cargando catálogo…</p>}
    {catalog && <fieldset disabled={saving} className="min-w-0 space-y-4">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonClass} disabled={items.length >= 200} onClick={() => {
          const item: Deliverable = { ...newTask(), team: TEAMS[0], phase: 1, activities: [] };
          open(item);
        }}>Agregar entregable</button>
        <button type="button" className={secondaryButtonClass} disabled={!dirty} onClick={() => void save(items)}>{saving ? "Guardando…" : "Guardar catálogo"}</button>
      </div>
      <section className={panelClass}>
        <h2 className="mb-3 text-lg font-semibold">Entregables</h2>
        <ol className="max-h-[65vh] space-y-1 overflow-y-auto">
          {items.map((item, index) => <li key={item.id} className="flex items-center gap-2 rounded-lg bg-white/5 p-2">
            <button type="button" className="min-w-0 flex-1 break-words text-left" aria-haspopup="dialog"
              onClick={() => open(item)}>
              <span className="text-white">{item.name}</span>
              <span className="block text-xs text-white/60">{PHASES[item.phase - 1]} · {item.team}</span>
            </button>
            <OrderButtons index={index} length={items.length} name={item.name || "entregable"}
              onMove={delta => updateItems(reorder(items, index, delta))} />
          </li>)}
        </ol>
      </section>
    </fieldset>}
    {editing && <InventoryDialog label="Central" title={original ? "Editar entregable" : "Agregar entregable"} onClose={close}>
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
  return <div className="space-y-4">
    <Field label="Nombre">
      <input autoFocus required className={inputClass} maxLength={160} value={item.name} onChange={event => onChange({ ...item, name: event.target.value })} />
    </Field>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Fase habitual">
        <select className={inputClass} value={item.phase} onChange={event => onChange({ ...item, phase: Number(event.target.value) })}>
          {PHASES.map((phase, index) => <option key={phase} value={index + 1}>{phase}</option>)}
        </select>
      </Field>
      <Field label="Equipo habitual">
        <select className={inputClass} value={item.team} onChange={event => onChange({ ...item, team: event.target.value as Team })}>
          {TEAMS.map(team => <option key={team}>{team}</option>)}
        </select>
      </Field>
    </div>
    <div className="space-y-2">
      <h3 className="font-semibold">Relación con otro entregable</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Entregable de referencia">
          <select className={inputClass} value={item.dependency?.deliverableId ?? ""} onChange={event => {
            const { dependency, ...rest } = item;
            const deliverableId = event.target.value;
            onChange(deliverableId ? { ...rest, dependency: { deliverableId, type: dependency?.type ?? "Finish-To-Start" } } : rest);
          }}>
            <option value="">Sin relación</option>
            {alternatives.map(value => <option key={value.id} value={value.id}>{value.name}</option>)}
          </select>
        </Field>
        <Field label="Tipo de relación">
          <select className={inputClass} disabled={!item.dependency} value={item.dependency?.type ?? ""} onChange={event => {
            const type = DEPENDENCY_TYPES.find(type => type === event.target.value);
            if (type && item.dependency) onChange({ ...item, dependency: { ...item.dependency, type } });
          }}>
            <option value="" disabled>Selecciona un entregable</option>
            {DEPENDENCY_TYPES.map(type => <option key={type}>{type}</option>)}
          </select>
        </Field>
      </div>
      <p className="text-xs text-white/60">La relación va del entregable de referencia al que estás editando.</p>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">Actividades</h3>
      <button type="button" className={secondaryButtonClass} disabled={item.activities.length >= 100}
        onClick={() => onChange({ ...item, activities: [...item.activities, { ...newTask(), subtasks: [] }] })}>Agregar actividad</button>
    </div>
    <ol className="space-y-3">
      {item.activities.map((activity, index) => {
        function update(patch: Partial<typeof activity>) {
          onChange({ ...item, activities: item.activities.map(value => value.id === activity.id ? { ...value, ...patch } : value) });
        }
        return <li key={activity.id} className="space-y-3 rounded-xl bg-white/5 p-3">
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-40 flex-1">
              <Field label={`Actividad ${index + 1}`}>
                <input className={inputClass} maxLength={160} value={activity.name} onChange={event => update({ name: event.target.value })} />
              </Field>
            </div>
            <OrderButtons index={index} length={item.activities.length} name={activity.name || `actividad ${index + 1}`}
              onMove={delta => onChange({ ...item, activities: reorder(item.activities, index, delta) })} />
            <button type="button" className={orderClass} aria-label={`Quitar actividad ${index + 1}`} onClick={() => {
              if (activity.subtasks.length && !window.confirm("¿Quitar la actividad y sus subactividades?")) return;
              onChange({ ...item, activities: item.activities.filter(value => value.id !== activity.id) });
            }}>Quitar</button>
          </div>
          <ol className="space-y-2 border-l border-white/15 pl-3">
            {activity.subtasks.map((subtask, subIndex) => <li key={subtask.id} className="flex flex-wrap items-end gap-2">
              <div className="min-w-36 flex-1">
                <Field label={`Subactividad ${subIndex + 1}`}>
                  <input className={inputClass} maxLength={160} value={subtask.name} onChange={event => {
                    const name = event.target.value;
                    update({ subtasks: activity.subtasks.map(value => value.id === subtask.id ? { ...value, name } : value) });
                  }} />
                </Field>
              </div>
              <OrderButtons index={subIndex} length={activity.subtasks.length} name={subtask.name || `subactividad ${subIndex + 1}`}
                onMove={delta => update({ subtasks: reorder(activity.subtasks, subIndex, delta) })} />
              <button type="button" className={orderClass} aria-label={`Quitar subactividad ${subIndex + 1}`}
                onClick={() => update({ subtasks: activity.subtasks.filter(value => value.id !== subtask.id) })}>Quitar</button>
            </li>)}
          </ol>
          <button type="button" className={secondaryButtonClass} disabled={activity.subtasks.length >= 100}
            onClick={() => update({ subtasks: [...activity.subtasks, newTask()] })}>Agregar subactividad</button>
        </li>;
      })}
    </ol>
  </div>;
}
