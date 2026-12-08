"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/src/Context/AuthContext";
import { canAccessCentral } from "@/lib/central/access";
import { PHASES, TEAMS, type Catalog, type Deliverable, type Task, type Team } from "@/lib/central/model";
import { opsRequest } from "@/lib/operacional/client";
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
  const [selectedId, setSelectedId] = useState("");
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
  const selected = items.find(item => item.id === selectedId);

  function updateItems(items: Deliverable[]) {
    setCatalog(current => current ? { ...current, items } : current);
    setDirty(true);
    setNotice("");
  }

  async function save() {
    if (!catalog) return;
    const incomplete = items.find(item => !item.name.trim() || item.activities.some(
      activity => !activity.name.trim() || activity.subtasks.some(subtask => !subtask.name.trim()),
    ));
    if (incomplete) {
      setSelectedId(incomplete.id);
      setError("Completa los nombres del entregable y de sus actividades y subactividades.");
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      setCatalog(await opsRequest(endpoint, catalog));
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
    {error && <p role="alert" className="text-red-300">{error}</p>}
    {notice && <p role="status" className="text-emerald-300">{notice}</p>}
    {!catalog && !error && <p role="status">Cargando catálogo…</p>}
    {catalog && <fieldset disabled={saving} className="min-w-0 space-y-4">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonClass} disabled={items.length >= 200} onClick={() => {
          const item: Deliverable = { ...newTask(), team: TEAMS[0], phase: 1, activities: [] };
          updateItems([...items, item]);
          setSelectedId(item.id);
        }}>Agregar entregable</button>
        <button type="button" className={secondaryButtonClass} disabled={!dirty} onClick={save}>{saving ? "Guardando…" : "Guardar catálogo"}</button>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.55fr)]">
        <section className={panelClass}>
          <h2 className="mb-3 text-lg font-semibold">Entregables</h2>
          <ol className="max-h-[65vh] space-y-1 overflow-y-auto">
            {items.map((item, index) => <li key={item.id} className="flex items-center gap-2 rounded-lg bg-white/5 p-2">
              <button type="button" className="min-w-0 flex-1 break-words text-left" aria-pressed={selectedId === item.id}
                onClick={() => setSelectedId(item.id)}>
                <span className={selectedId === item.id ? "text-emerald-300" : "text-white"}>{item.name || "Nuevo entregable"}</span>
                <span className="block text-xs text-white/60">{PHASES[item.phase - 1]} · {item.team}</span>
              </button>
              <OrderButtons index={index} length={items.length} name={item.name || "entregable"}
                onMove={delta => updateItems(reorder(items, index, delta))} />
            </li>)}
          </ol>
        </section>
        <section className={panelClass}>
          {selected ? <DeliverableEditor key={selected.id} item={selected} onChange={edited => {
            updateItems(items.map(item => item.id === edited.id ? edited : item));
          }} onRemove={() => {
            if (!window.confirm("¿Quitar este entregable y sus actividades del catálogo predeterminado?")) return;
            updateItems(items.filter(item => item.id !== selected.id));
            setSelectedId("");
          }} /> : <p className="text-white/65">Selecciona un entregable para editarlo.</p>}
        </section>
      </div>
    </fieldset>}
  </main>;
}

function DeliverableEditor({ item, onChange, onRemove }: {
  item: Deliverable;
  onChange: (item: Deliverable) => void;
  onRemove: () => void;
}) {
  return <div className="space-y-4">
    <h2 className="text-lg font-semibold">Editar entregable</h2>
    <Field label="Nombre">
      <input className={inputClass} maxLength={160} value={item.name} onChange={event => onChange({ ...item, name: event.target.value })} />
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
    <button type="button" className={secondaryButtonClass} onClick={onRemove}>Quitar entregable</button>
  </div>;
}
