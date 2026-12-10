"use client";

import { useEffect, useState } from "react";
import { Copy } from "lucide-react";
import { useAuth } from "@/src/Context/AuthContext";
import OperationalNav from "@/app/components/operacional/OperationalNav";
import { buttonClass, Field, inputClass, panelClass, secondaryButtonClass } from "@/app/components/inventario/InventoryShell";
import { PHASES } from "@/lib/central/model";
import { canOperate } from "@/lib/operacional/catalog";
import { opsRequest } from "@/lib/operacional/client";
import { mondayBoardQuery, mondayColumns, type MondayConfig } from "@/lib/operacional/monday";

const path = "/api/operacional/monday";
type Project = { code: string; name: string };

export default function MondayPage() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!canOperate(user?.email)) return <p className="p-8 text-white">Tu cuenta no tiene acceso a Operacional.</p>;
  return <MondaySettings key={user?.uid} />;
}

function MondaySettings() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [code, setCode] = useState("");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void opsRequest(path).then(data => { if (active) setProjects(data.projects); })
      .catch(error => { if (active) setError(error.message); });
    return () => { active = false; };
  }, []);

  return <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 text-white sm:px-8">
    <OperationalNav active="monday" />
    <section className={`${panelClass} space-y-3`}>
      <h2 className="text-xl font-semibold">Monday por proyecto</h2>
      <div className="max-w-lg">
        <Field label="Proyecto">
          <select className={inputClass} value={code} disabled={busy} onChange={event => {
            if (dirty && !window.confirm("¿Cambiar de proyecto y descartar los cambios sin guardar?")) return;
            setCode(event.target.value);
            setDirty(false);
          }}>
            <option value="">Selecciona un proyecto</option>
            {projects.map(project => <option key={project.code} value={project.code}>{project.code} · {project.name}</option>)}
          </select>
        </Field>
      </div>
      {error && <p role="alert" className="text-red-300">{error}</p>}
    </section>
    {code ? <ProjectMondayForm key={code} code={code} dirty={dirty} setDirty={setDirty} busy={busy} setBusy={setBusy} />
      : <MondayHelp boardId="" />}
  </main>;
}

function ProjectMondayForm({ code, dirty, setDirty, busy, setBusy }: {
  code: string;
  dirty: boolean;
  setDirty: (dirty: boolean) => void;
  busy: boolean;
  setBusy: (busy: boolean) => void;
}) {
  const [config, setConfig] = useState<MondayConfig | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void opsRequest(`${path}?project=${encodeURIComponent(code)}`).then(data => {
      if (active) setConfig(data);
    }).catch(error => { if (active) setError(error.message); });
    return () => { active = false; };
  }, [code, attempt]);

  function update(patch: Partial<MondayConfig>) {
    setConfig(current => current ? { ...current, ...patch } : current);
    setDirty(true);
    setNotice("");
  }

  async function save() {
    if (!config) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setConfig(await opsRequest(path, { ...config, code }));
      setDirty(false);
      setNotice("Configuración guardada.");
    } catch (error) {
      setError(error instanceof Error ? error.message : "No se pudo guardar.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
    <form className={`${panelClass} space-y-4`} onSubmit={event => { event.preventDefault(); void save(); }}>
      {error && <p role="alert" className="text-red-300">{error}</p>}
      {notice && <p role="status" className="text-emerald-200">{notice}</p>}
      {!config && !error && <p role="status">Cargando configuración…</p>}
      {!config && error && <button type="button" className={secondaryButtonClass} onClick={() => { setError(""); setAttempt(value => value + 1); }}>Reintentar</button>}
      {config && <fieldset disabled={busy} className="space-y-4">
        <Field label="ID del tablero">
          <input className={inputClass} inputMode="numeric" required pattern="[1-9][0-9]{0,24}" maxLength={25}
            placeholder="1234567890" value={config.boardId} onChange={event => update({ boardId: event.target.value.trim() })} />
        </Field>
        <fieldset className="space-y-2">
          <legend className="font-semibold">Grupos por fase</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {PHASES.map((phase, index) => <Field key={phase} label={phase}>
              <input className={inputClass} maxLength={120} placeholder="ID del grupo" value={config.groupIds[index]}
                onChange={event => update({ groupIds: config.groupIds.map((id, i) => i === index ? event.target.value : id) })} />
            </Field>)}
          </div>
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="font-semibold">Columnas del tablero</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {(Object.entries(mondayColumns) as [keyof typeof mondayColumns, string][]).map(([key, label]) =>
              <Field key={key} label={label}>
                <input className={inputClass} maxLength={120} placeholder="ID de columna" value={config.columns[key] ?? ""}
                  onChange={event => update({ columns: { ...config.columns, [key]: event.target.value } })} />
              </Field>)}
          </div>
        </fieldset>
        <p className="text-sm text-white/65">Puedes dejar vacíos los grupos o columnas que todavía no estén definidos en Monday.</p>
        <button type="submit" className={buttonClass} disabled={!dirty || !config.boardId}>{busy ? "Guardando…" : "Guardar configuración"}</button>
      </fieldset>}
    </form>
    <MondayHelp boardId={config?.boardId ?? ""} />
  </div>;
}

function MondayHelp({ boardId }: { boardId: string }) {
  const query = mondayBoardQuery(boardId);
  const [message, setMessage] = useState("");
  return <aside className={`${panelClass} min-w-0 space-y-3`}>
    <h2 className="text-lg font-semibold">Cómo obtener los IDs</h2>
    <ol className="list-decimal space-y-2 pl-5 text-sm text-white/75">
      <li>Abre el tablero de Monday. Copia el número que sigue a <code>/boards/</code> en la URL y pégalo en <strong>ID del tablero</strong>.</li>
      <li>En el Developer Center de Monday, abre <a className="text-emerald-200 underline" href="https://developer.monday.com/api-reference/docs/api-playground" target="_blank" rel="noreferrer">API Playground</a> y ejecuta esta consulta. Si todavía no pegaste el ID arriba, reemplaza el número de ejemplo por el de tu tablero.</li>
      <li>Usa <code>title</code> para reconocer cada grupo o columna y pega su valor <code>id</code> en el campo correspondiente.</li>
    </ol>
    <pre className="overflow-x-auto rounded-xl border border-white/10 bg-black/25 p-3 text-sm text-emerald-100">{query}</pre>
    <button type="button" className={secondaryButtonClass} onClick={async () => {
      try { await navigator.clipboard.writeText(query); setMessage("Consulta copiada."); }
      catch { setMessage("Selecciona el texto de la consulta para copiarlo."); }
    }}><Copy size={15} aria-hidden="true" />Copiar consulta</button>
    {message && <p role="status" className="text-sm text-white/70">{message}</p>}
  </aside>;
}
