import { NextRequest, NextResponse } from "next/server";
import { adminDB } from "@/lib/firebaseAdmin";
import { identify, projectCatalog } from "@/lib/operacional/server";
import { type Change, type Charter } from "@/lib/project-charter/model";
import { InvalidCharter, parseSave } from "@/lib/project-charter/validate";

export const dynamic = "force-dynamic";

class Conflict extends Error {}

function failure(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

async function requestContext(req: NextRequest) {
  const user = await identify(req);
  if (!user) return null;
  const [projects, profile] = await Promise.all([
    projectCatalog(),
    adminDB.collection("users").doc(user.uid).get(),
  ]);
  const assignments = profile.get("pmProjects");
  const isAdmin = user.admin === true;
  return {
    actor: user.uid,
    projects: projects.filter(project =>
      project.code !== "OTRO" &&
      (isAdmin || (Array.isArray(assignments) && assignments.includes(project.label))),
    ).map(({ code, name }) => ({ code, name })),
  };
}

const charters = adminDB.collection("project_charters");

export async function GET(req: NextRequest) {
  try {
    const context = await requestContext(req);
    if (!context) return failure("Inicia sesión.", 401);
    const code = req.nextUrl.searchParams.get("project");
    if (!code) return NextResponse.json({ projects: context.projects });
    if (!context.projects.some(project => project.code === code)) {
      return failure("Sin acceso a este proyecto.", 403);
    }
    const ref = charters.doc(code);
    const [doc, changes] = await Promise.all([
      ref.get(),
      ref.collection("changes").orderBy("version", "desc").limit(20).get(),
    ]);
    return NextResponse.json({
      charter: doc.data() ?? null,
      changes: changes.docs.map(change => change.data()),
    });
  } catch (error) {
    console.error("Error al cargar Project Charter", error);
    return failure("No se pudo cargar el Charter.", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const context = await requestContext(req);
    if (!context) return failure("Inicia sesión.", 401);
    const code = req.nextUrl.searchParams.get("project");
    if (!code || !context.projects.some(project => project.code === code)) {
      return failure("Sin acceso a este proyecto.", 403);
    }
    const input = parseSave(await req.json().catch(() => null));
    const ref = charters.doc(code);
    const result = await adminDB.runTransaction(async transaction => {
      const existing = (await transaction.get(ref)).data() as Charter | undefined;
      if ((existing?.version ?? 0) !== input.charter.version) {
        throw new Conflict("Otro usuario guardó cambios. Recarga el Charter antes de volver a guardar.");
      }
      const phaseChanged = existing && existing.phase !== input.charter.phase;
      if (existing && input.charter.phase > existing.phase + 1) {
        throw new InvalidCharter("Solo puedes avanzar a la fase siguiente.");
      }
      if (phaseChanged && (!input.review || input.kind !== "Desarrollo")) {
        throw new InvalidCharter("Para cambiar de fase, registra un cambio de Desarrollo y la referencia del Design Review.");
      }
      const charter = { ...input.charter, version: input.charter.version + 1 };
      const change: Change = {
        version: charter.version,
        actor: context.actor,
        at: new Date().toISOString(),
        kind: input.kind,
        reason: input.reason,
        fromPhase: existing?.phase ?? null,
        toPhase: charter.phase,
        review: phaseChanged ? input.review : "",
      };
      transaction.set(ref, charter);
      transaction.create(ref.collection("changes").doc(String(charter.version)), change);
      return { charter, change };
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof InvalidCharter) return failure(error.message, 400);
    if (error instanceof Conflict) return failure(error.message, 409);
    console.error("Error al guardar Project Charter", error);
    return failure("No se pudo guardar el Charter.", 500);
  }
}
