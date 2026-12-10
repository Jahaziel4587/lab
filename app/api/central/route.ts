import { NextRequest, NextResponse } from "next/server";
import { adminDB } from "@/lib/firebaseAdmin";
import { projectCatalog } from "@/lib/operacional/server";
import { PHASES, planFromCatalog, type Card, type Plan, type Team } from "@/lib/central/model";
import {
  centralAccess, centralError, enforceSize, InvalidInput, location, parseCards, readCatalog, record, StaleVersion, version,
} from "@/lib/central/server";

export const dynamic = "force-dynamic";

const plans = adminDB.collection("central_plans");

type LegacyDeliverable = {
  name: string;
  department: Team;
  placements: { id: string; phase: number; milestone: string }[];
};

function isPhase(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= PHASES.length;
}

async function projectContext(req: NextRequest) {
  const projects = (await projectCatalog()).filter(project => project.code !== "OTRO");
  const code = req.nextUrl.searchParams.get("project");
  return { projects, code, allowed: projects.some(project => project.code === code) };
}

export async function GET(req: NextRequest) {
  const denied = await centralAccess(req);
  if (denied) return denied;
  try {
    const { projects, code, allowed } = await projectContext(req);
    if (!code) {
      const global = req.nextUrl.searchParams.get("view") === "global";
      const [saved, configs] = global ? await Promise.all([
        plans.select("cards").get(),
        adminDB.collection("operacional_monday_proyectos").select("boardId").get(),
      ]) : [null, null];
      const configured = new Set(configs?.docs.filter(doc => doc.get("boardId")).map(doc => doc.id));
      const byCode = new Map(saved?.docs.map(doc => [doc.id, doc.data().cards as Card[]]));
      return NextResponse.json({
        projects: projects.map(({ code, name }) => {
          const cards = byCode.get(code);
          return {
            code, name,
            ...(global ? { mondayConfigured: !!cards && configured.has(code) } : {}),
            ...(cards ? { phaseCounts: PHASES.map((_, index) => cards.filter(card => card.phase === index + 1).length) } : {}),
          };
        }),
      });
    }
    if (!allowed) return NextResponse.json({ error: "Proyecto inválido." }, { status: 404 });
    const doc = await plans.doc(code).get();
    const savedCards = doc.get("cards") as Card[] | undefined;
    const legacy = savedCards ? [] : (await adminDB.collection("project_charters").doc(code).get())
      .get("deliverables") as LegacyDeliverable[] | undefined;
    const cards = savedCards ?? (legacy ?? []).flatMap(item => item.placements.map(placement => ({
      id: placement.id, name: item.name, team: item.department, phase: placement.phase,
      draft: placement.milestone !== "Final",
    })));
    const phase = doc.get("currentPhase");
    const plan: Plan = {
      currentPhase: isPhase(phase) ? phase : null,
      version: doc.get("version") ?? 0,
      cards: savedCards !== undefined || cards.length > 0
        ? cards.map(card => ({ ...card, ...location(card) }))
        : planFromCatalog(await readCatalog()),
    };
    return NextResponse.json(plan);
  } catch (error) {
    return centralError(error);
  }
}

export async function POST(req: NextRequest) {
  const denied = await centralAccess(req);
  if (denied) return denied;
  try {
    const { code, allowed } = await projectContext(req);
    if (!code || !allowed) return NextResponse.json({ error: "Proyecto inválido." }, { status: 404 });
    const input = record(await req.json().catch(() => null));
    const expected = version(input.version);
    const phase = input.currentPhase;
    if (phase !== undefined && phase !== null && !isPhase(phase)) {
      throw new InvalidInput("Selecciona una fase actual válida.");
    }
    const cards = parseCards(input.cards);
    const ref = plans.doc(code);
    const next = await adminDB.runTransaction(async transaction => {
      const doc = await transaction.get(ref);
      if ((doc.get("version") ?? 0) !== expected) throw new StaleVersion();
      const storedPhase = doc.get("currentPhase");
      const plan: Plan = {
        version: expected + 1, cards,
        currentPhase: phase === undefined ? (isPhase(storedPhase) ? storedPhase : null) : phase,
      };
      enforceSize(plan);
      transaction.set(ref, plan);
      return plan;
    });
    return NextResponse.json(next);
  } catch (error) {
    return centralError(error);
  }
}
