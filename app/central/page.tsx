"use client";

import { useEffect, useState } from "react";
import { GripVertical, X } from "lucide-react";
import { useAuth } from "@/src/Context/AuthContext";
import { canAccessCentral } from "@/lib/central/access";
import { PHASES, TEAMS, moveCard, type Plan, type Team } from "@/lib/central/model";
import { opsRequest } from "@/lib/operacional/client";
import { buttonClass, Field, inputClass, panelClass } from "@/app/components/inventario/InventoryShell";

type Project = { code: string; name: string };

export default function CentralPage() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!canAccessCentral(user?.email)) return <p className="p-8 text-white">Tu cuenta no tiene acceso a Central.</p>;
  return <Central key={user?.uid} />;
}

function Central() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [code, setCode] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void opsRequest("/api/central").then(data => {
      if (active) setProjects(data.projects);
    }).catch(error => {
      if (active) setError(error.message);
    });
    return () => { active = false; };
  }, []);

  return <main className="mx-auto max-w-screen-2xl space-y-5 px-4 py-8 text-white sm:px-8">
    <h1 className="text-3xl font-bold">Central</h1>
    <div className="max-w-md">
      <Field label="Proyecto">
        <select className={inputClass} value={code} disabled={saving} onChange={event => {
          if (dirty && !window.confirm("¿Cambiar de proyecto y descartar los cambios sin guardar?")) return;
          setDirty(false);
          setCode(event.target.value);
        }}>
          <option value="">Selecciona un proyecto</option>
          {projects.map(project => <option key={project.code} value={project.code}>{project.code} · {project.name}</option>)}
        </select>
      </Field>
    </div>
    {error && <p role="alert" className="text-red-300">{error}</p>}
    {code && <Board key={code} code={code} dirty={dirty} setDirty={setDirty} saving={saving} setSaving={setSaving} />}
  </main>;
}

function Board({ code, dirty, setDirty, saving, setSaving }: {
  code: string;
  dirty: boolean;
  setDirty: (value: boolean) => void;
  saving: boolean;
  setSaving: (value: boolean) => void;
}) {
  const path = `/api/central?project=${encodeURIComponent(code)}`;
  const [plan, setPlan] = useState<Plan | null>(null);
  const [selected, setSelected] = useState("");
  const [dragged, setDragged] = useState("");
  const [target, setTarget] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    void opsRequest(path).then(data => {
      if (active) setPlan(data);
    }).catch(error => {
      if (active) setError(error.message);
    });
    return () => { active = false; };
  }, [path]);

  if (!plan) return error ? <p role="alert" className="text-red-300">{error}</p> : <p role="status">Cargando plan…</p>;
  const current = plan;

  function move(id: string, phase: number, team: Team, beforeId?: string) {
    const cards = moveCard(current.cards, id, phase, team, beforeId);
    if (cards !== current.cards) {
      setPlan({ ...current, cards });
      setDirty(true);
      setNotice("");
    }
    setSelected("");
  }

  async function save() {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      setPlan(await opsRequest(path, current));
      setDirty(false);
      setNotice("Plan guardado.");
    } catch (error) {
      setError(error instanceof Error ? error.message : "No se pudo guardar.");
    } finally {
      setSaving(false);
    }
  }

  return <section className={panelClass}>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-lg font-semibold">Plan de entregables</h2>
        <p className="text-sm text-white/65">Arrastra una tarjeta o selecciónala y elige su destino.</p>
      </div>
      <button className={buttonClass} onClick={save} disabled={saving || (!dirty && (current.version > 0 || !current.cards.length))}>
        {saving ? "Guardando…" : "Guardar plan"}
      </button>
    </div>
    {error && <p role="alert" className="mb-3 text-red-300">{error}</p>}
    {notice && <p role="status" className="mb-3 text-emerald-300">{notice}</p>}
    {current.cards.length === 0 && <p className="mb-3 text-sm text-white/65">Este plan no tiene entregables.</p>}
    <div className="overflow-x-auto" tabIndex={0} aria-label="Plan de entregables por equipo y fase"
      onKeyDown={event => { if (event.key === "Escape") setSelected(""); }}>
      <table className="w-full min-w-[990px] table-fixed border-separate border-spacing-1 text-left text-sm">
        <thead><tr>
          <th scope="col" className="w-36 p-2 text-white/65">Equipo</th>
          {PHASES.map((label, index) => <th scope="col" key={label} className="rounded-lg bg-emerald-400/15 p-2 text-emerald-100">{index + 1}. {label}</th>)}
        </tr></thead>
        <tbody>{TEAMS.map(team => <tr key={team}>
          <th scope="row" className="p-2 align-top font-medium">{team}</th>
          {PHASES.map((label, index) => {
            const phase = index + 1;
            const cell = `${team}-${phase}`;
            return <td key={label} className={`rounded-lg border p-2 align-top ${target === cell ? "border-emerald-300 bg-emerald-400/15" : "border-transparent bg-white/[0.045]"}`}
              onDragOver={event => {
                if (!dragged || saving) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                setTarget(cell);
              }}
              onDrop={event => {
                if (!dragged || saving) return;
                event.preventDefault();
                move(dragged, phase, team);
                setTarget("");
                setDragged("");
              }}>
              <div className="min-h-12 space-y-2">
                {current.cards.filter(card => card.phase === phase && card.team === team).map(card => (
                  <div key={card.id} className={`rounded-lg border bg-neutral-900 p-2 ${selected === card.id ? "border-emerald-300" : "border-white/15"}`}
                    onDrop={event => {
                      if (!dragged || saving) return;
                      event.preventDefault();
                      event.stopPropagation();
                      move(dragged, phase, team, card.id);
                      setTarget("");
                      setDragged("");
                    }}>
                    <div className="flex items-start gap-1">
                      <button type="button" draggable={!saving} disabled={saving}
                        className="flex w-full cursor-grab items-start gap-1.5 break-words text-left font-medium active:cursor-grabbing"
                        aria-pressed={selected === card.id}
                        onClick={() => setSelected(selected === card.id ? "" : card.id)}
                        onDragStart={event => {
                          event.dataTransfer.setData("text/plain", card.id);
                          event.dataTransfer.effectAllowed = "move";
                          setSelected("");
                          setDragged(card.id);
                        }}
                        onDragEnd={() => { setDragged(""); setTarget(""); }}>
                        <GripVertical className="mt-0.5 shrink-0 text-white/45" size={15} aria-hidden="true" />
                        <span className="min-w-0">{card.name}</span>
                      </button>
                      <button type="button" disabled={saving} title="Quitar del plan" aria-label={`Quitar ${card.name} del plan`}
                        className="grid h-7 w-7 shrink-0 place-items-center rounded text-white/60 hover:bg-red-500/15 hover:text-red-200"
                        onClick={() => {
                          setPlan({ ...current, cards: current.cards.filter(item => item.id !== card.id) });
                          setDirty(true);
                          setNotice("");
                          if (selected === card.id) setSelected("");
                        }}>
                        <X size={15} aria-hidden="true" />
                      </button>
                    </div>
                    {!!card.collaborators?.length && <p className="mt-1 pl-5 text-xs text-white/65">
                      Con {card.collaborators.join(", ")}
                    </p>}
                    <label className="mt-1 flex items-center gap-2 pl-5 text-xs text-white/75">
                      <input type="checkbox" checked={card.draft} disabled={saving} aria-label={`Draft de ${card.name}`}
                        onChange={event => {
                          const draft = event.target.checked;
                          setPlan({ ...current, cards: current.cards.map(item => item.id === card.id ? { ...item, draft } : item) });
                          setDirty(true);
                          setNotice("");
                        }} />
                      {card.draft ? "Draft" : "Final"}
                    </label>
                  </div>
                ))}
                {selected && <button className="w-full rounded border border-emerald-300/40 py-2 text-xs text-emerald-100"
                  disabled={saving} aria-label={`Mover a ${team}, ${label}`} onClick={() => move(selected, phase, team)}>
                  Mover aquí
                </button>}
              </div>
            </td>;
          })}
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}
