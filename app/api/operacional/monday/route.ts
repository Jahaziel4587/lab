import { NextRequest, NextResponse } from "next/server";
import { adminDB } from "@/lib/firebaseAdmin";
import { canOperate, identify, projectCatalog } from "@/lib/operacional/server";
import { emptyMondayConfig, isBoardId, mondayColumns, type MondayConfig } from "@/lib/operacional/monday";
import { PHASES } from "@/lib/central/model";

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
    return NextResponse.json(doc.data() ?? emptyMondayConfig());
  } catch (error) {
    return errorResponse(error);
  }
}

function optionalId(raw: unknown) {
  const value = typeof raw === "string" ? raw.trim() : null;
  if (value === null || (value && !/^[a-zA-Z0-9_-]{1,120}$/.test(value))) {
    throw new ConfigError("Pega únicamente el ID del grupo o de la columna.", 400);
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
    if (!Array.isArray(data.groupIds) || data.groupIds.length !== PHASES.length) {
      throw new ConfigError("Revisa los grupos de las fases.", 400);
    }
    const groupIds = data.groupIds.map(optionalId);
    const columns: MondayConfig["columns"] = {};
    for (const key of Object.keys(mondayColumns) as (keyof typeof mondayColumns)[]) {
      const id = optionalId(data.columns?.[key] ?? "");
      if (id) columns[key] = id;
    }
    const next: MondayConfig = { version: version + 1, boardId, groupIds, columns };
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
