import { NextRequest, NextResponse } from "next/server";
import { adminDB } from "@/lib/firebaseAdmin";
import { canOperate, identify, projectCatalog } from "@/lib/operacional/server";
import { emptyMondayConfig, isBoardId, mondayColumns, type MondayConfig } from "@/lib/operacional/monday";

import { MondayRequestError, mondayBoardAccessQuery, mondayRequest } from "@/lib/monday/client";

export const dynamic = "force-dynamic";

const configs = adminDB.collection("operacional_monday_proyectos");
class ConfigError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function authorized(req: NextRequest) {
  const user = await identify(req);
  if (!user) throw new ConfigError("Inicia sesión.", 401);
  if (!canOperate(user.email)) throw new ConfigError("Sin acceso a Operacional.", 403);
  return user;
}

function errorResponse(error: unknown) {
  if (error instanceof ConfigError) return NextResponse.json({ error: error.message }, { status: error.status });
  console.error("Configuración de Monday", error);
  return NextResponse.json({ error: "No se pudo procesar la configuración de Monday." }, { status: 500 });
}

export async function GET(req: NextRequest) {
  try {
    await authorized(req);
    const projects = (await projectCatalog()).filter(project => project.code !== "OTRO");
    const code = req.nextUrl.searchParams.get("project");
    if (!code) return NextResponse.json({ projects: projects.map(({ code, name }) => ({ code, name })) });
    if (!projects.some(project => project.code === code)) throw new ConfigError("Proyecto inválido.", 404);
    const doc = await configs.doc(code).get();
    const config = doc.data() ?? emptyMondayConfig();
    if (req.nextUrl.searchParams.get("check") === "1") return NextResponse.json(await checkConnection(config.boardId));
    return NextResponse.json(config);
  } catch (error) {
    return errorResponse(error);
  }
}

async function checkConnection(board: string) {
  if (!isBoardId(board)) throw new ConfigError("Guarda un ID de tablero válido antes de probar.", 400);
  if (!process.env.MONDAY_API_TOKEN) throw new ConfigError("Production no tiene configurado MONDAY_API_TOKEN.", 503);
  async function query<T>(stage: string, query: string, variables?: Record<string, unknown>) {
    try {
      return await mondayRequest<T>(query, variables, { signal: AbortSignal.timeout(10000) });
    } catch (error) {
      if (error instanceof MondayRequestError) {
        const reference = (error.requestId ?? "").match(/^[a-zA-Z0-9_-]{1,100}$/)?.[0];
        const detail = error.message.replace(/[\x00-\x1f\x7f]+/g, " ").slice(0, 350);
        throw new ConfigError(`${stage} (HTTP ${error.status}): ${detail}${reference ? ` · Referencia: ${reference}` : ""}`, 502);
      }
      throw new ConfigError(`${stage}: no llegó una respuesta desde Monday.`, 502);
    }
  }

  const { me } = await query<{ me: { id: string; name: string } | null }>("Al autenticar el token de BioanaCentral", "query { me { id name } }");
  if (!me) throw new ConfigError("Monday no devolvió la cuenta del token de BioanaCentral.", 502);
  const { boards } = await query<{ boards: { id: string; name: string; access_level?: string }[] }>(
    `Al consultar el tablero con la cuenta ${me.name} (${me.id})`, mondayBoardAccessQuery, { board },
  );
  const found = boards.find(item => String(item.id) === board);
  if (!found) throw new ConfigError(`Monday reconoció a ${me.name} (${me.id}), pero esa cuenta no puede consultar el tablero ${board}.`, 403);
  const access = found.access_level === "edit" ? " · Acceso de edición" : found.access_level === "view" ? " · Solo lectura" : "";
  return { message: `Cuenta: ${me.name} (${me.id}) · Tablero: ${found.name} (${board})${access}` };
}

function optionalId(raw: unknown) {
  const value = typeof raw === "string" ? raw.trim() : null;
  if (value === null || (value && !/^[a-zA-Z0-9_-]{1,120}$/.test(value))) {
    throw new ConfigError("Pega únicamente el ID de la columna.", 400);
  }
  return value;
}

export async function POST(req: NextRequest) {
  try {
    const user = await authorized(req);
    const data = await req.json().catch(() => null);
    const code = data?.code;
    if (typeof code !== "string" || code === "OTRO" || !(await projectCatalog()).some(project => project.code === code)) {
      throw new ConfigError("Proyecto inválido.", 404);
    }
    const version = data.version;
    if (!Number.isSafeInteger(version) || version < 0) throw new ConfigError("Versión inválida.", 400);
    const boardId = typeof data.boardId === "string" ? data.boardId.trim() : "";
    if (!isBoardId(boardId)) throw new ConfigError("El ID del tablero debe contener solo números y ser mayor que cero.", 400);
    const columns: MondayConfig["columns"] = {};
    for (const key of Object.keys(mondayColumns) as (keyof typeof mondayColumns)[]) {
      const id = optionalId(data.columns?.[key] ?? "");
      if (id) columns[key] = id;
    }
    const next: MondayConfig = { version: version + 1, boardId, columns };
    const ref = configs.doc(code);
    const event = adminDB.collection("operacional_auditoria").doc();
    await adminDB.runTransaction(async tx => {
      const before = (await tx.get(ref)).data();
      if ((before?.version ?? 0) !== version) throw new ConfigError("La configuración cambió. Vuelve a abrir el proyecto.", 409);
      tx.set(ref, next);
      tx.create(event, { action: "monday", target: code, before: before ?? null, fields: next, actor: user.uid, at: new Date().toISOString() });
    });
    return NextResponse.json(next);
  } catch (error) {
    return errorResponse(error);
  }
}
