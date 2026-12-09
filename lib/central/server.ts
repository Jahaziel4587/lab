import { NextRequest, NextResponse } from "next/server";
import { adminDB } from "@/lib/firebaseAdmin";
import { identify } from "@/lib/operacional/server";
import { canAccessCentral } from "./access";
import { defaultCatalog } from "./defaults";
import { PHASES, TEAMS, normalizeTeam, type Card, type Catalog, type Dependency, type Team } from "./model";

export class InvalidInput extends Error {}
export class StaleVersion extends Error {}

export async function centralAccess(req: NextRequest) {
  const user = await identify(req);
  if (!user) return NextResponse.json({ error: "Inicia sesión." }, { status: 401 });
  if (!canAccessCentral(user.email)) {
    return NextResponse.json({ error: "Tu cuenta no tiene acceso a Central." }, { status: 403 });
  }
  return null;
}

export function centralError(error: unknown) {
  if (error instanceof InvalidInput) return NextResponse.json({ error: error.message }, { status: 400 });
  if (error instanceof StaleVersion) return NextResponse.json({
    error: "Hay cambios guardados en otra sesión. Selecciona el proyecto de nuevo o recarga la página.",
  }, { status: 409 });
  console.error("Central", error);
  return NextResponse.json({ error: "No se pudo completar la operación en Central." }, { status: 500 });
}

export const catalogRef = adminDB.collection("central_settings").doc("deliverables");

export async function readCatalog(): Promise<Catalog> {
  const catalog = (await catalogRef.get()).data() as Catalog | undefined ?? defaultCatalog;
  return {
    ...catalog,
    items: catalog.items.map(({ dependency, ...item }: Catalog["items"][number] & { dependency?: Dependency }) => ({
      ...item,
      ...location(item),
      dependencies: item.dependencies ?? (dependency ? [dependency] : []),
    })),
  };
}

export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new InvalidInput("Datos inválidos.");
  return value as Record<string, unknown>;
}

export function list(value: unknown, max: number) {
  if (!Array.isArray(value) || value.length > max) throw new InvalidInput(`Se permiten hasta ${max} elementos en esta lista.`);
  return value as unknown[];
}

export function version(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new InvalidInput("Versión inválida.");
  return value;
}

export function location(data: Record<string, unknown>) {
  const { phase } = data;
  const team = data.team === "Prototipado" ? normalizeTeam(data.team) : data.team;
  if (typeof phase !== "number" || !Number.isInteger(phase) || phase < 1 || phase > PHASES.length ||
    !TEAMS.includes(team as Team)) throw new InvalidInput("Selecciona una fase y un equipo válidos.");
  const collaborators = data.collaborators === undefined ? [] : list(data.collaborators, TEAMS.length).map(value => {
    const normalized = value === "Prototipado" ? normalizeTeam(value) : value;
    if (!TEAMS.includes(normalized as Team)) throw new InvalidInput("Selecciona equipos colaboradores válidos.");
    return normalized as Team;
  });
  return { phase, team: team as Team, collaborators: [...new Set(collaborators)].filter(value => value !== team) };
}

export function identifier(value: unknown) {
  if (typeof value !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(value)) throw new InvalidInput("Identificador inválido.");
  return value;
}

export function taskParser() {
  const ids = new Set<string>();
  return (data: Record<string, unknown>) => {
    const id = identifier(data.id);
    if (ids.has(id)) throw new InvalidInput("Hay identificadores duplicados.");
    ids.add(id);
    const name = typeof data.name === "string" ? data.name.trim() : "";
    if (!name || name.length > 160) throw new InvalidInput("Escribe un nombre de hasta 160 caracteres para cada elemento.");
    return { id, name };
  };
}

export function parseCards(value: unknown): Card[] {
  const task = taskParser();
  return list(value, 3000).map(raw => {
    const card = record(raw);
    if (typeof card.draft !== "boolean") throw new InvalidInput("Selecciona Draft o Final.");
    return {
      ...task(card), ...location(card), draft: card.draft,
      ...(card.deliverableId === undefined ? {} : { deliverableId: identifier(card.deliverableId) }),
    };
  });
}

export function enforceSize(value: unknown) {
  if (Buffer.byteLength(JSON.stringify(value), "utf8") > 600_000) throw new InvalidInput("El registro supera el tamaño máximo.");
}
