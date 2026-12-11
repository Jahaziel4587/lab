"use client";

import { useEffect, useState } from "react";
import { Copy } from "lucide-react";
import { useAuth } from "@/src/Context/AuthContext";
import OperationalNav from "@/app/components/operacional/OperationalNav";
import { buttonClass, Field, inputClass, panelClass, secondaryButtonClass } from "@/app/components/inventario/InventoryShell";
import { canOperate } from "@/lib/operacional/catalog";
import { opsRequest } from "@/lib/operacional/client";
import { importMondayBoard, matchingMondayColumns, mondayBoardQuery, mondayColumns, suggestMondayColumns, type ImportedMondayBoard, type MondayConfig } from "@/lib/operacional/monday";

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
  const [checking, setChecking] = useState(false);
  const [json, setJson] = useState("");
  const [importedBoard, setImportedBoard] = useState<ImportedMondayBoard | null>(null);
  const [importError, setImportError] = useState("");
  const [importNotice, setImportNotice] = useState("");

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

  function importColumns() {
    if (!config) return;
    setImportError("");
    setImportNotice("");
    try {
      const board = importMondayBoard(json, config.boardId);
      const columns = suggestMondayColumns(board, config.boardId === board.id ? config.columns : {});
      setImportedBoard(board);
      update({ boardId: board.id, columns });
      setJson("");
      setImportNotice(`${board.name}: ${Object.keys(columns).length} campos rellenados. Revisa la selección antes de guardar.`);
    } catch (error) {
      setImportError(error instanceof Error ? error.message : "No se pudo importar la respuesta.");
    }
  }

  async function checkConnection() {
    setChecking(true);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await opsRequest(`${path}?project=${encodeURIComponent(code)}&check=1`);
      setNotice(result.message);
    } catch (error) {
      setError(error instanceof Error ? error.message : "No se pudo probar la conexión.");
    } finally {
      setChecking(false);
      setBusy(false);
    }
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
            placeholder="1234567890" value={config.boardId} onChange={event => {
              const boardId = event.target.value.trim();
              if (boardId === config.boardId) return;
              if (Object.values(config.columns).some(Boolean) && !window.confirm("¿Cambiar el ID del tablero y limpiar sus columnas asignadas?")) return;
              setImportedBoard(null);
              setImportNotice("");
              setImportError("");
              update({ boardId, columns: {} });
            }} />
        </Field>
        <p className="text-sm text-white/65">Central crea un grupo por cada entregable de la fase que envíes.</p>
        <fieldset className="space-y-2">
          <legend className="font-semibold">Columnas del tablero</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {(Object.entries(mondayColumns) as [keyof typeof mondayColumns, string][]).map(([key, label]) =>
              <Field key={key} label={label}>
                {importedBoard ? <select className={inputClass} value={config.columns[key] ?? ""}
                  onChange={event => update({ columns: { ...config.columns, [key]: event.target.value } })}>
                  <option value="">Sin asignar</option>
                  {matchingMondayColumns(importedBoard, key).map(column => <option key={column.id} value={column.id}
                    disabled={Object.entries(config.columns).some(([field, id]) => field !== key && id === column.id)}>
                    {column.title} · {column.type} · {column.id}
                  </option>)}
                </select> : <input className={inputClass} maxLength={120} placeholder="ID de columna" value={config.columns[key] ?? ""}
                  onChange={event => update({ columns: { ...config.columns, [key]: event.target.value } })} />}
              </Field>)}
          </div>
        </fieldset>
        <p className="text-sm text-white/65">Puedes dejar vacías las columnas que todavía no estén definidas en Monday.</p>
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={buttonClass} disabled={!dirty || !config.boardId}>{busy && !checking ? "Guardando…" : "Guardar configuración"}</button>
          <button type="button" className={secondaryButtonClass} onClick={checkConnection} disabled={dirty || !config.boardId}>
            {checking ? "Probando…" : "Probar conexión"}
          </button>
        </div>
      </fieldset>}
    </form>
    <div className="min-w-0 space-y-4">
      {config && <section className={`${panelClass} space-y-3`}>
        <h2 className="text-lg font-semibold">Importar IDs de Monday</h2>
        <fieldset disabled={busy} className="space-y-3">
          <Field label="Respuesta JSON del API Playground">
            <textarea className={`${inputClass} min-h-28 font-mono`} spellCheck={false} value={json}
              placeholder='{"data":{"boards":[...]}}' onChange={event => { setJson(event.target.value); setImportError(""); }} />
          </Field>
          <button type="button" className={secondaryButtonClass} disabled={!json.trim()} onClick={importColumns}>Importar IDs</button>
          {importedBoard && <button type="button" className={`${secondaryButtonClass} ml-2`} onClick={() => {
            setImportedBoard(null);
            setImportNotice("");
          }}>Editar IDs manualmente</button>}
        </fieldset>
        {importError && <p role="alert" className="text-sm text-red-300">{importError}</p>}
        {importNotice && <p role="status" className="text-sm text-emerald-200">{importNotice}</p>}
      </section>}
      <MondayHelp boardId={config?.boardId ?? ""} />
    </div>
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
      <li>Copia la respuesta completa y pégala en <strong>Importar IDs de Monday</strong>. Revisa las coincidencias y guarda la configuración.</li>
    </ol>
    <pre className="overflow-x-auto rounded-xl border border-white/10 bg-black/25 p-3 text-sm text-emerald-100">{query}</pre>
    <button type="button" className={secondaryButtonClass} onClick={async () => {
      try { await navigator.clipboard.writeText(query); setMessage("Consulta copiada."); }
      catch { setMessage("Selecciona el texto de la consulta para copiarlo."); }
    }}><Copy size={15} aria-hidden="true" />Copiar consulta</button>
    {message && <p role="status" className="text-sm text-white/70">{message}</p>}
  </aside>;
}
