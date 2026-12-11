import { NextRequest, NextResponse } from "next/server";
import { adminDB } from "@/lib/firebaseAdmin";
import { centralAccess, centralError, InvalidInput, readCatalog, StaleVersion } from "@/lib/central/server";
import { PHASES, type Plan } from "@/lib/central/model";
import { MondaySyncError, phaseEntries, readProgress, sendPhase } from "@/lib/central/monday-sync";
import { roleKey, type ResourcePlan } from "@/lib/central/resources";
import { isBoardId, type MondayConfig } from "@/lib/operacional/monday";
import { projectCatalog } from "@/lib/operacional/server";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const denied = await centralAccess(req);
  if (denied) return denied;
  try {
    const input = await req.json().catch(() => null);
    const code = input?.code;
    if (typeof code !== "string" || code === "OTRO" || !(await projectCatalog()).some(project => project.code === code)) {
      throw new InvalidInput("Selecciona un proyecto válido.");
    }
    const [snapshot, config, catalog] = await Promise.all([
      adminDB.collection("central_plans").doc(code).get(),
      adminDB.collection("operacional_monday_proyectos").doc(code).get(),
      readCatalog(),
    ]);
    const plan = snapshot.data() as Plan | undefined;
    const phase = plan?.currentPhase;
    if (!plan || !phase || !Number.isInteger(phase) || phase < 1 || phase > PHASES.length) {
      throw new InvalidInput("Guarda el plan con una fase actual para enviarlo a Monday.");
    }
    if (plan.version !== input.version) throw new StaleVersion();
    const board = config.get("boardId");
    if (typeof board !== "string" || !isBoardId(board)) throw new InvalidInput("Configura el tablero de este proyecto en Operacional → Monday.");
    if (!process.env.MONDAY_API_TOKEN) throw new InvalidInput("La integración de Monday no tiene configurado el token en este entorno.");
    if (input.boardId !== undefined && input.boardId !== board) throw new InvalidInput("El tablero cambió durante el envío. Revisa la configuración antes de continuar.");
    const entries = phaseEntries(plan.cards, catalog.items, phase);
    return NextResponse.json({ boardId: board, ...await sendPhase(code, board, entries) });
  } catch (error) {
    if (error instanceof InvalidInput || error instanceof StaleVersion) return centralError(error);
    console.error("Envío a Monday", error);
    if (error instanceof MondaySyncError) return NextResponse.json({ error: error.message }, { status: 502 });
    return NextResponse.json({ error: "No se pudo confirmar el envío a Monday. Revisa el tablero y vuelve a intentar para continuar con lo pendiente." }, { status: 502 });
  }
}


export async function GET(req: NextRequest) {
  const denied = await centralAccess(req);
  if (denied) return denied;
  try {
    const code = req.nextUrl.searchParams.get("project");
    if (!code || code === "OTRO" || !(await projectCatalog()).some(project => project.code === code)) {
      throw new InvalidInput("Selecciona un proyecto válido.");
    }
    const [snapshot, config, catalog, resources] = await Promise.all([
      adminDB.collection("central_plans").doc(code).get(),
      adminDB.collection("operacional_monday_proyectos").doc(code).get(),
      readCatalog(),
      adminDB.collection("central_resources").doc(code).get(),
    ]);
    const plan = snapshot.data() as Plan | undefined;
    const monday = config.data() as MondayConfig | undefined;
    if (!plan || !monday || !isBoardId(monday.boardId)) return NextResponse.json({ groups: null });
    const roles = new Map<string, string[]>();
    for (const position of (resources.data() as ResourcePlan | undefined)?.positions ?? []) {
      if (!position.team) continue;
      const key = roleKey(position.title);
      roles.set(key, [...(roles.get(key) ?? []), position.team]);
    }
    return NextResponse.json({ groups: await readProgress(code, monday.boardId, monday.columns ?? {}, plan.cards, catalog.items, roles) });
  } catch (error) {
    if (error instanceof InvalidInput) return centralError(error);
    console.error("Avance de Monday", error);
    return NextResponse.json({ error: "No se pudo consultar el avance de Monday." }, { status: 502 });
  }
}
