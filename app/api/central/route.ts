import { NextRequest, NextResponse } from "next/server";
import { adminDB } from "@/lib/firebaseAdmin";
import { projectCatalog } from "@/lib/operacional/server";
import { PHASES, planFromCatalog, type Card, type Plan, type Team } from "@/lib/central/model";
import {
  centralAccess, centralError, enforceSize, location, parseCards, readCatalog, record, StaleVersion, version,
} from "@/lib/central/server";

export const dynamic = "force-dynamic";

const plans = adminDB.collection("central_plans");

type LegacyDeliverable = {
  name: string;
  department: Team;
  placements: { id: string; phase: number; milestone: string }[];
};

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
      const saved = req.nextUrl.searchParams.get("view") === "global" ? await plans.select("cards").get() : null;
      const byCode = new Map(saved?.docs.map(doc => [doc.id, doc.data().cards as Card[]]));
      return NextResponse.json({
        projects: projects.map(({ code, name }) => {
          const cards = byCode.get(code);
          return {
            code, name,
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
    const plan: Plan = {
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
    const next: Plan = { version: expected + 1, cards: parseCards(input.cards) };
    enforceSize(next);
    const ref = plans.doc(code);
    await adminDB.runTransaction(async transaction => {
      const current = (await transaction.get(ref)).get("version") ?? 0;
      if (current !== expected) throw new StaleVersion();
      transaction.set(ref, next);
    });
    return NextResponse.json(next);
  } catch (error) {
    return centralError(error);
  }
}
