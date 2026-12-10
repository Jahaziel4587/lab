"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ClipboardList, GripVertical, LayoutGrid, Users, X } from "lucide-react";
import { useAuth } from "@/src/Context/AuthContext";
import { canAccessCentral } from "@/lib/central/access";
import { PHASES, TEAMS, copyCard, moveCard, type Plan, type Team } from "@/lib/central/model";
import { opsRequest } from "@/lib/operacional/client";
import { buttonClass, Field, inputClass, panelClass, secondaryButtonClass } from "@/app/components/inventario/InventoryShell";

import type { CentralProject } from "@/lib/central/resources";
import MondayProgress, { ProgressBar } from "./MondayProgress";
import type { ProgressGroup } from "@/lib/central/monday-progress";
import ResourceManager from "./ResourceManager";

type Project = CentralProject & { phaseCounts?: number[]; mondayConfigured?: boolean };
const sections = ["Global", "Project Charter", "Gestionar recursos"] as const;
type Section = typeof sections[number];
const sectionIcons = [LayoutGrid, ClipboardList, Users];

const planTeamLabels: Record<Team, string> = {
  "Project Management": "Project Manager",
  "Diseño / Ingeniería": "Design / Engineering Team",
  Testing: "Testing Team",
  Calidad: "Quality Team",
  Producción: "Manufacturing Team",
  Validación: "Validation Team",
};

export default function CentralPage() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!canAccessCentral(user?.email)) return <p className="p-8 text-white">Tu cuenta no tiene acceso a Central.</p>;
  return <Central key={user?.uid} />;
}

function Central() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [section, setSection] = useState<Section>("Global");
  const [globalReady, setGlobalReady] = useState(false);
  const [code, setCode] = useState("");
  const [showProjects, setShowProjects] = useState(true);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void opsRequest(section === "Global" ? "/api/central?view=global" : "/api/central").then(data => {
      if (active) { setProjects(data.projects); setError(""); setGlobalReady(section === "Global"); }
    }).catch(error => {
      if (active) setError(error.message);
    });
    return () => { active = false; };
  }, [section]);

  function navigate(next: Section, project = code) {
    if (saving || (dirty && !window.confirm("¿Descartar los cambios sin guardar?"))) return;
    setDirty(false);
    setCode(project);
    if (next === "Project Charter") setShowProjects(!project);
    if (next !== section) setGlobalReady(false);
    setSection(next);
  }

  const selectedProject = projects?.find(project => project.code === code);

  return <main className="mx-auto max-w-screen-2xl space-y-5 px-4 py-6 text-white sm:px-8">
    <nav aria-label="Secciones de Central" className="sticky top-16 z-20 flex w-full flex-nowrap gap-1 overflow-x-auto rounded-2xl border border-white/10 bg-[#0d1512] p-1 backdrop-blur-xl sm:top-20">
      {sections.map((item, index) => {
        const Icon = sectionIcons[index];
        return <button key={item} type="button" disabled={saving} aria-current={section === item ? "page" : undefined}
          className={`inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-medium transition sm:px-4 sm:text-sm lg:flex-1 lg:justify-center ${section === item ? "bg-emerald-400/10 text-emerald-300" : "text-white/60 hover:bg-white/5 hover:text-white"}`}
          onClick={() => { if (item !== section) navigate(item); }}><Icon className="hidden sm:block" size={16} aria-hidden="true" />{item}</button>;
      })}
    </nav>
    {error && <p role="alert" className="text-red-300">{error}</p>}
    {(!projects || (section === "Global" && !globalReady)) && !error && <p role="status">Cargando proyectos…</p>}
    {projects && section === "Global" && globalReady && <GlobalBoard projects={projects} onOpen={project => navigate("Project Charter", project)} />}
    {projects && section === "Project Charter" && <>
      <h1 className="text-2xl font-bold">Project Charter</h1>
      {selectedProject && <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 p-3">
        <p className="font-medium"><span className="text-emerald-200">{selectedProject.code}</span> · {selectedProject.name}</p>
        <button type="button" className={secondaryButtonClass} aria-expanded={showProjects} aria-controls="central-project-picker"
          onClick={() => setShowProjects(value => !value)}>
          {showProjects ? "Ocultar proyectos" : "Cambiar proyecto"}
          <ChevronDown size={16} className={showProjects ? "rotate-180" : ""} aria-hidden="true" />
        </button>
      </div>}
      <div id="central-project-picker" hidden={!!selectedProject && !showProjects}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {projects.map(project => <button key={project.code} type="button" disabled={saving} aria-pressed={code === project.code}
            className={`min-w-0 rounded-xl border px-3 py-2 text-left text-sm hover:bg-white/10 ${code === project.code ? "border-emerald-400/60 bg-emerald-400/10" : "border-white/10 bg-white/5"}`}
            onClick={() => { if (code === project.code) setShowProjects(false); else navigate(section, project.code); }}>
            <span className="block text-xs text-emerald-200">{project.code}</span>
            <span className="block break-words font-medium">{project.name}</span>
          </button>)}
        </div>
      </div>
      {code && <Board key={code} code={code} dirty={dirty} setDirty={setDirty} saving={saving} setSaving={setSaving} />}
    </>}
    {projects && section === "Gestionar recursos" && <ResourceManager projects={projects} initialCode={code}
      dirty={dirty} setDirty={setDirty} saving={saving} setSaving={setSaving} />}
  </main>;
}

function GlobalBoard({ projects, onOpen }: { projects: Project[]; onOpen: (code: string) => void }) {
  const [progress, setProgress] = useState<Record<string, ProgressGroup[] | string | null>>({});
  const [selected, setSelected] = useState<Project | null>(null);
  const [busy, setBusy] = useState(false);
  const configured = projects.filter(project => project.mondayConfigured);
  async function refresh() {
    setBusy(true);
    try {
      for (let index = 0; index < configured.length; index += 3) {
        await Promise.all(configured.slice(index, index + 3).map(async project => {
          try {
            const result: { groups: ProgressGroup[] | null } = await opsRequest(`/api/central/monday?project=${encodeURIComponent(project.code)}`);
            setProgress(current => ({ ...current, [project.code]: result.groups }));
          } catch (error) {
            setProgress(current => ({ ...current, [project.code]: error instanceof Error ? error.message : "Avance no disponible." }));
          }
        }));
      }
    } finally {
      setBusy(false);
    }
  }
  const selectedProgress = selected ? progress[selected.code] : undefined;
  return <section className={panelClass}>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-2xl font-bold">Global</h1>
      <button type="button" className={secondaryButtonClass} disabled={busy || !configured.length} onClick={refresh}>
        {busy ? "Consultando Monday…" : "Consultar avance en Monday"}
      </button>
    </div>
    <div className="overflow-x-auto" tabIndex={0} aria-label="Vista de proyectos por fase">
      <table className="w-full min-w-[760px] table-fixed border-separate border-spacing-1 text-left text-sm">
        <thead><tr><th scope="col" className="w-52 p-2">Proyecto</th>
          {PHASES.map(phase => <th scope="col" key={phase} className="rounded-lg bg-emerald-400/15 p-2 text-emerald-100">{phase}</th>)}
          <th scope="col" className="w-44 p-2">Avance Monday</th>
        </tr></thead>
        <tbody>{projects.map(project => {
          const outcome = progress[project.code];
          return <tr key={project.code}>
          <th scope="row" className="rounded-lg bg-white/5 p-2">
            <button type="button" className="text-left text-emerald-100 hover:underline" onClick={() => onOpen(project.code)}>{project.code} · {project.name}</button>
          </th>
          {project.phaseCounts ? project.phaseCounts.map((count, index) => <td key={PHASES[index]}
            className="rounded-lg bg-white/5 p-2 text-white/75">{count ? `${count} ${count === 1 ? "entregable" : "entregables"}` : "—"}</td>)
            : <td colSpan={PHASES.length} className="rounded-lg bg-white/5 p-2 text-white/55">Sin plan guardado</td>}
          <td className="rounded-lg bg-white/5 p-2 text-xs text-white/65">
            {Array.isArray(outcome) ?
              <button type="button" className="w-full rounded text-left hover:bg-white/5" onClick={() => setSelected(project)}>
                <ProgressBar tasks={outcome.flatMap(group => group.tasks)} label="Ver avance" />
              </button> : typeof outcome === "string" ? outcome : project.mondayConfigured ? "Por consultar" : "—"}
          </td>
        </tr>;})}</tbody>
      </table>
    </div>
    {selected && Array.isArray(selectedProgress) && <MondayProgress title={`${selected.code} · ${selected.name}`}
      groups={selectedProgress} onClose={() => setSelected(null)} />}
  </section>;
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
  const [savedPhase, setSavedPhase] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [selected, setSelected] = useState("");
  const [dragged, setDragged] = useState("");
  const [target, setTarget] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    void opsRequest(path).then(data => {
      if (active) { setPlan(data); setSavedPhase(data.currentPhase); }
    }).catch(error => {
      if (active) setError(error.message);
    });
    return () => { active = false; };
  }, [path]);

  if (!plan) return error ? <p role="alert" className="text-red-300">{error}</p> : <p role="status">Cargando plan…</p>;
  const current = plan;
  const selectedCard = current.cards.find(card => card.id === selected);

  function move(id: string, phase: number, team: Team, beforeId?: string) {
    const cards = moveCard(current.cards, id, phase, team, beforeId);
    if (cards !== current.cards) {
      setPlan({ ...current, cards });
      setDirty(true);
      setNotice("");
    }
    setSelected("");
  }

  function copy(phase: number, team: Team) {
    const cards = copyCard(current.cards, selected, crypto.randomUUID(), phase, team);
    if (cards === current.cards) return;
    setPlan({ ...current, cards });
    setDirty(true);
    setNotice("");
    setSelected("");
  }

  async function sendToMonday(plan: Plan) {
    setSending(true);
    setError("");
    setNotice("Verificando entregables de la fase en Monday…");
    let created = 0;
    try {
      let boardId: string | undefined;
      for (let batch = 0; batch < 25; batch++) {
        const result: { boardId: string; created: number; remaining: number } = await opsRequest("/api/central/monday", { code, version: plan.version, boardId });
        boardId = result.boardId;
        created += result.created;
        if (!result.remaining) {
          setNotice(created ? "Envío de la fase a Monday completado." : "No hay entregables ni tareas pendientes de enviar.");
          return;
        }
        setNotice(`Enviando a Monday… Quedan ${result.remaining} registros pendientes.`);
      }
      setNotice("Hay registros pendientes. Pulsa Enviar o verificar en Monday para continuar.");
    } catch (error) {
      setNotice("El plan está guardado. Puedes retomar el envío desde este proyecto.");
      setError(error instanceof Error ? error.message : "No se pudo completar el envío a Monday.");
    } finally {
      setSending(false);
    }
  }

  async function save() {
    const nextPhase = current.currentPhase;
    const phaseChanged = nextPhase !== null && nextPhase !== savedPhase;
    if (phaseChanged) {
      const phase = PHASES[nextPhase - 1];
      const warning = savedPhase === null ? "" : " Asegúrate de archivar los entregables de la fase anterior.";
      if (!window.confirm(`Se enviarán al tablero de Monday los entregables de ${phase}.${warning}`)) return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const saved: Plan = await opsRequest(path, current);
      setPlan(saved);
      setSavedPhase(saved.currentPhase);
      setDirty(false);
      setNotice("Plan guardado.");
      if (phaseChanged) await sendToMonday(saved);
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
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Fase actual">
          <select className={inputClass} value={current.currentPhase ?? ""} disabled={saving} onChange={event => {
            const currentPhase = event.target.value ? Number(event.target.value) : null;
            setPlan({ ...current, currentPhase });
            setDirty(true);
            setNotice("");
          }}>
            <option value="">Sin definir</option>
            {PHASES.map((phase, index) => <option key={phase} value={index + 1}>{index + 1}. {phase}</option>)}
          </select>
        </Field>
        <button type="button" className={secondaryButtonClass} disabled={saving || dirty || !current.version || !current.currentPhase}
          title={dirty ? "Guarda el plan antes de enviarlo" : undefined}
          onClick={async () => { setSaving(true); try { await sendToMonday(current); } finally { setSaving(false); } }}>
          {sending ? "Verificando Monday…" : "Enviar o verificar en Monday"}
        </button>
        <button className={buttonClass} onClick={save} disabled={saving || (!dirty && (current.version > 0 || !current.cards.length))}>
          {saving ? "Guardando…" : "Guardar plan"}
        </button>
      </div>
    </div>
    {error && <p role="alert" className="mb-3 text-red-300">{error}</p>}
    {notice && <p role="status" className="mb-3 text-emerald-300">{notice}</p>}
    {current.cards.length === 0 && <p className="mb-3 text-sm text-white/65">Este plan no tiene entregables.</p>}
    <div className="overflow-x-auto" tabIndex={0} aria-label="Plan de entregables por equipo y fase"
      onKeyDown={event => { if (event.key === "Escape") setSelected(""); }}>
      <table className="w-full min-w-[990px] table-fixed border-separate border-spacing-1 text-left text-sm">
        <thead><tr>
          <th scope="col" className="w-36 p-2 text-white/65">Department</th>
          {PHASES.map((label, index) => <th scope="col" key={label} className={`rounded-lg p-2 text-emerald-100 ${current.currentPhase === index + 1 ? "bg-emerald-500/30 ring-1 ring-inset ring-emerald-300/65" : "bg-emerald-400/15"}`}>
            {index + 1}. {label}
            {current.currentPhase === index + 1 && <span className="block text-xs font-normal text-emerald-100">Fase actual</span>}
          </th>)}
        </tr></thead>
        <tbody>{TEAMS.map(team => <tr key={team}>
          <th scope="row" className="p-2 align-top font-medium">{planTeamLabels[team]}</th>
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
                      Con {card.collaborators.map(team => planTeamLabels[team]).join(", ")}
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
                {selectedCard && <div className={`grid gap-1.5 ${selectedCard.phase !== phase ? "grid-cols-2" : ""}`}>
                  <button type="button" className="rounded border border-emerald-300/40 py-2 text-xs text-emerald-100"
                    disabled={saving} aria-label={`Mover a ${planTeamLabels[team]}, ${label}`} onClick={() => move(selected, phase, team)}>
                    Mover aquí
                  </button>
                  {selectedCard.phase !== phase && <button type="button"
                    className="rounded border border-emerald-300/40 bg-emerald-400/10 py-2 text-xs text-emerald-100 hover:bg-emerald-400/20"
                    disabled={saving} aria-label={`Copiar a ${planTeamLabels[team]}, ${label}`} onClick={() => copy(phase, team)}>
                    Copiar aquí
                  </button>}
                </div>}
              </div>
            </td>;
          })}
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}
