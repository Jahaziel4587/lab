"use client";

import { useEffect, useState, type FormEvent } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "@/src/firebase/firebaseConfig";
import { opsRequest } from "@/lib/operacional/client";
import {
  DEPARTMENTS, MILESTONES, PHASES, emptyCharter,
  type Change, type Charter, type Deliverable, type Placement,
} from "@/lib/project-charter/model";
import {
  Field, buttonClass, inputClass, panelClass, secondaryButtonClass,
} from "@/app/components/inventario/InventoryShell";

type Project = { code: string; name: string };
const dateFormat = new Intl.DateTimeFormat("es-MX", {
  dateStyle: "medium", timeStyle: "short", timeZone: "America/Mexico_City",
});

function phaseOptions() {
  return PHASES.map((phase, index) => <option key={phase} value={index + 1}>{index + 1}. {phase}</option>);
}

function newPlacement(phase: number): Placement {
  return { id: crypto.randomUUID(), phase, milestone: "Draft", completed: false };
}

export default function ProjectCharterPage() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [session, setSession] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let request = 0;
    const unsubscribe = onAuthStateChanged(auth, user => {
      const current = ++request;
      setSession(user?.uid ?? "");
      setProjects(null);
      setError("");
      if (!user) return;
      void opsRequest("/api/project-charter").then(result => {
        if (request === current) setProjects(result.projects);
      }).catch(error => {
        if (request === current) setError(error.message);
      });
    });
    return () => { request++; unsubscribe(); };
  }, []);

  return <main className="mx-auto max-w-screen-2xl space-y-5 px-4 py-8 text-white sm:px-8">
    <h1 className="text-3xl font-bold">Project Charter</h1>
    {error ? <p role="alert" className="text-red-300">{error}</p>
      : !projects ? <p role="status">Cargando proyectos…</p>
      : projects.length === 0 ? <p>No tienes proyectos asignados como PM.</p>
      : <ProjectPicker key={session} projects={projects} />}
  </main>;
}

function ProjectPicker({ projects }: { projects: Project[] }) {
  const [code, setCode] = useState(projects.length === 1 ? projects[0].code : "");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const project = projects.find(project => project.code === code);

  return <>
    <div className="max-w-md">
      <Field label="Proyecto">
        <select className={inputClass} disabled={saving} value={code} onChange={event => {
          if (dirty && !window.confirm("¿Descartar los cambios sin guardar?")) return;
          setCode(event.target.value);
          setDirty(false);
        }}>
          <option value="">Selecciona un proyecto</option>
          {projects.map(project => <option key={project.code} value={project.code}>{project.code} · {project.name}</option>)}
        </select>
      </Field>
    </div>
    {project && <CharterEditor key={project.code} code={project.code} onDirty={setDirty} onSaving={setSaving} />}
  </>;
}

function CharterEditor({ code, onDirty, onSaving }: {
  code: string;
  onDirty: (dirty: boolean) => void;
  onSaving: (saving: boolean) => void;
}) {
  const path = `/api/project-charter?project=${encodeURIComponent(code)}`;
  const [charter, setCharter] = useState<Charter | null>(null);
  const [savedPhase, setSavedPhase] = useState(1);
  const [changes, setChanges] = useState<Change[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [kind, setKind] = useState("");
  const [reason, setReason] = useState("");
  const [review, setReview] = useState("");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void opsRequest(path).then(data => {
      if (!active) return;
      const current = data.charter ?? emptyCharter;
      setCharter(current);
      setSavedPhase(current.phase);
      setChanges(data.changes);
    }).catch(error => {
      if (active) setError(error.message);
    });
    return () => { active = false; };
  }, [path, loadAttempt]);

  if (!charter) return error
    ? <div className="space-y-3"><p role="alert" className="text-red-300">{error}</p>
        <button className={secondaryButtonClass} onClick={reload}>Volver a cargar</button></div>
    : <p role="status">Cargando Charter…</p>;

  const draft = charter;
  const selected = draft.deliverables.find(deliverable => deliverable.id === selectedId);
  const existing = draft.version > 0;
  const phaseChanged = existing && draft.phase !== savedPhase;
  const reviewLabel = draft.phase > savedPhase
    ? "Referencia al Design Review firmado (FRM.010.02)"
    : "Referencia al Design Review que documenta el regreso (FRM.010.02)";

  function update(patch: Partial<Charter>) {
    setCharter({ ...draft, ...patch });
    setDirty(true);
    onDirty(true);
    setNotice("");
  }

  function reload() {
    if (dirty && !window.confirm("¿Descartar los cambios sin guardar y recargar?")) return;
    setError("");
    setNotice("");
    setCharter(null);
    setDirty(false);
    onDirty(false);
    setSelectedId("");
    setKind("");
    setReason("");
    setReview("");
    setLoadAttempt(attempt => attempt + 1);
  }

  function updateDeliverable(deliverable: Deliverable) {
    update({ deliverables: draft.deliverables.map(item => item.id === deliverable.id ? deliverable : item) });
  }

  function addDeliverable(department: Deliverable["department"], phase: number) {
    const item: Deliverable = {
      id: crypto.randomUUID(), name: "", owner: "", department, placements: [newPlacement(phase)],
    };
    update({ deliverables: [...draft.deliverables, item] });
    setSelectedId(item.id);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    const incomplete = draft.deliverables.find(deliverable => !deliverable.name.trim());
    if (incomplete) {
      setSelectedId(incomplete.id);
      setError("Escribe el nombre del entregable antes de guardar.");
      return;
    }
    setBusy(true);
    onSaving(true);
    setError("");
    setNotice("");
    try {
      const data = await opsRequest(path, { charter: draft, kind: phaseChanged ? "Desarrollo" : kind, reason, review });
      setCharter(data.charter);
      setSavedPhase(data.charter.phase);
      setChanges(current => [data.change, ...current].slice(0, 20));
      setReason("");
      setReview("");
      setKind("");
      setDirty(false);
      onDirty(false);
      setNotice("Charter guardado.");
    } catch (error) {
      setError(error instanceof Error ? error.message : "No se pudo guardar.");
    } finally {
      setBusy(false);
      onSaving(false);
    }
  }

  return <form onSubmit={save}>
    <fieldset disabled={busy} className="min-w-0 space-y-5">
      <section className={panelClass}>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Alcance">
            <textarea className={inputClass} rows={3} required maxLength={5000} value={draft.scope}
              onChange={event => update({ scope: event.target.value })} />
          </Field>
          <Field label="Equipo y responsabilidades">
            <textarea className={inputClass} rows={3} required maxLength={5000} value={draft.team}
              onChange={event => update({ team: event.target.value })} />
          </Field>
          <Field label={existing ? "Fase registrada del proyecto" : "Fase al incorporar el proyecto"}>
            <select className={inputClass} value={draft.phase}
              onChange={event => update({ phase: Number(event.target.value) })}>
              {phaseOptions().filter((_, index) => !existing || index + 1 <= savedPhase + 1)}
            </select>
          </Field>
        </div>
      </section>

      <section className={panelClass}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Plan de entregables</h2>
          <button type="button" className={buttonClass} disabled={draft.deliverables.length >= 200}
            onClick={() => addDeliverable(DEPARTMENTS[0], draft.phase)}>Agregar entregable</button>
        </div>
        {selected && <DeliverableEditor key={selected.id} item={selected} phase={draft.phase}
          onChange={updateDeliverable} onClose={() => setSelectedId("")} onRemove={() => {
            if (!window.confirm("¿Quitar el entregable y todos sus hitos del plan?")) return;
            update({ deliverables: draft.deliverables.filter(item => item.id !== selected.id) });
            setSelectedId("");
          }} />}
        <div className="overflow-x-auto" tabIndex={0} aria-label="Plan por departamento y fase">
          <table className="w-full table-fixed border-separate border-spacing-1 text-left text-sm min-w-[980px]">
            <thead><tr>
              <th scope="col" className="w-40 px-2 py-3 text-white/70">Departamento</th>
              {PHASES.map((label, index) => <th scope="col" key={label}
                className={`rounded-lg px-2 py-3 ${index + 1 === draft.phase ? "bg-emerald-400/15 text-emerald-200" : "bg-white/5"}`}>
                {index + 1}. {label}
              </th>)}
            </tr></thead>
            <tbody>{DEPARTMENTS.map(department => <tr key={department}>
              <th scope="row" className="px-2 py-2 align-top font-medium">{department}</th>
              {PHASES.map((label, index) => {
                const phase = index + 1;
                return <td key={label} className="rounded-lg bg-white/[0.04] p-2 align-top">
                  {draft.deliverables.filter(item => item.department === department).flatMap(item =>
                    item.placements.filter(placement => placement.phase === phase).map(placement =>
                      <button type="button" key={placement.id} className="mb-2 block w-full break-words rounded-lg border border-white/15 bg-white/5 p-2 text-left hover:border-emerald-300"
                        aria-pressed={selectedId === item.id}
                        onClick={() => setSelectedId(item.id)}>
                        <span className="block font-medium">{item.name || "Entregable sin nombre"}</span>
                        <span className="block text-xs text-emerald-200">{placement.milestone}{placement.completed ? " · Completado" : ""}</span>
                        {item.owner && <span className="block text-xs text-white/65">{item.owner}</span>}
                      </button>
                    )
                  )}
                  <button type="button" className="min-h-8 w-full rounded-md text-white/65 hover:bg-white/10 hover:text-white"
                    aria-label={`Agregar entregable de ${department} en fase ${phase}`}
                    disabled={draft.deliverables.length >= 200} onClick={() => addDeliverable(department, phase)}>+</button>
                </td>;
              })}
            </tr>)}</tbody>
          </table>
        </div>
      </section>

      <section className={`${panelClass} space-y-4`}>
        {(existing || draft.phase > 1) && <div className="grid gap-4 md:grid-cols-2">
          {existing && <Field label="Tipo de cambio">
            <select className={inputClass} required disabled={phaseChanged} value={phaseChanged ? "Desarrollo" : kind}
              onChange={event => setKind(event.target.value)}>
              <option value="">Selecciona el tipo</option>
              <option>Operacional</option>
              <option>Desarrollo</option>
            </select>
          </Field>}
          <Field label={existing ? "Motivo del cambio" : "Referencia o contexto de la fase actual"}>
            <input className={inputClass} required maxLength={600} value={reason} onChange={event => setReason(event.target.value)} />
          </Field>
          {phaseChanged && <Field label={reviewLabel}>
            <input className={inputClass} required maxLength={600} value={review} onChange={event => setReview(event.target.value)} />
          </Field>}
        </div>}
        <div className="flex flex-wrap gap-2">
          <button className={buttonClass} disabled={existing && !dirty}>{busy ? "Guardando…" : existing ? "Guardar cambios" : "Crear Charter"}</button>
          <button type="button" className={secondaryButtonClass} onClick={reload}>Recargar</button>
        </div>
        {error && <p role="alert" className="text-red-300">{error}</p>}
        {notice && <p role="status" className="text-emerald-300">{notice}</p>}
      </section>
      {changes.length > 0 && <section className={panelClass}>
        <h2 className="mb-2 text-lg font-semibold">Cambios recientes</h2>
        <ul className="divide-y divide-white/10">
          {changes.map(change => <li key={change.version} className="py-2 text-sm">
            <span className="font-medium">{change.kind}</span> · {dateFormat.format(new Date(change.at))}
            {change.fromPhase !== null && change.fromPhase !== change.toPhase &&
              <span> · Fase {change.fromPhase} → {change.toPhase}</span>}
            {change.reason && <p className="break-words text-white/70">{change.reason}</p>}
            {change.review && <p className="break-words text-white/70">Design Review · {change.review}</p>}
          </li>)}
        </ul>
      </section>}
    </fieldset>
  </form>;
}

function DeliverableEditor({ item, phase, onChange, onClose, onRemove }: {
  item: Deliverable;
  phase: number;
  onChange: (item: Deliverable) => void;
  onClose: () => void;
  onRemove: () => void;
}) {
  return <div className="mb-4 space-y-3 rounded-xl border border-emerald-300/30 bg-black/20 p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">Editar entregable</h3>
      <button type="button" className={secondaryButtonClass} onClick={onClose}>Cerrar edición</button>
    </div>
    <div className="grid gap-3 md:grid-cols-3">
      <Field label="Entregable">
        <input autoFocus required className={inputClass} maxLength={160} value={item.name} onChange={event => onChange({ ...item, name: event.target.value })} />
      </Field>
      <Field label="Departamento">
        <select className={inputClass} value={item.department} onChange={event => {
          const department = DEPARTMENTS.find(value => value === event.target.value);
          if (department) onChange({ ...item, department });
        }}>
          {DEPARTMENTS.map(department => <option key={department}>{department}</option>)}
        </select>
      </Field>
      <Field label="Responsable">
        <input className={inputClass} maxLength={120} value={item.owner} onChange={event => onChange({ ...item, owner: event.target.value })} />
      </Field>
    </div>
    {item.placements.map(placement => {
      const update = (patch: Partial<Placement>) => onChange({
        ...item, placements: item.placements.map(value => value.id === placement.id ? { ...value, ...patch } : value),
      });
      return <div key={placement.id} className="grid items-end gap-2 rounded-lg bg-white/5 p-2 sm:grid-cols-[2fr_1fr_auto_auto]">
        <Field label="Fase del hito">
          <select className={inputClass} value={placement.phase} onChange={event => update({ phase: Number(event.target.value) })}>{phaseOptions()}</select>
        </Field>
        <Field label="Tipo de hito">
          <select className={inputClass} value={placement.milestone} onChange={event => {
            const milestone = MILESTONES.find(value => value === event.target.value);
            if (milestone) update({ milestone });
          }}>{MILESTONES.map(value => <option key={value}>{value}</option>)}</select>
        </Field>
        <label className="flex min-h-11 items-center gap-2 px-2 text-sm">
          <input type="checkbox" checked={placement.completed} onChange={event => update({ completed: event.target.checked })} />
          Completado
        </label>
        <button type="button" className={secondaryButtonClass} disabled={item.placements.length <= 1}
          onClick={() => onChange({ ...item, placements: item.placements.filter(value => value.id !== placement.id) })}>Quitar hito</button>
      </div>;
    })}
    <div className="flex flex-wrap gap-2">
      <button type="button" className={secondaryButtonClass} disabled={item.placements.length >= 15}
        onClick={() => onChange({ ...item, placements: [...item.placements, newPlacement(phase)] })}>Agregar otro hito</button>
      <button type="button" className={secondaryButtonClass} onClick={onRemove}>Quitar entregable</button>
    </div>
  </div>;
}
