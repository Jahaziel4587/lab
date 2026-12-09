import { NextRequest, NextResponse } from "next/server";
import { adminDB } from "@/lib/firebaseAdmin";
import { projectCatalog } from "@/lib/operacional/server";
import { TEAMS, type Team } from "@/lib/central/model";
import { memberTeams, type OwnedWork, type ResourcePlan } from "@/lib/central/resources";
import { centralAccess, centralError, identifier, InvalidInput, list, readCatalog, record, StaleVersion, version } from "@/lib/central/server";

export const dynamic = "force-dynamic";

const resources = adminDB.collection("central_resources");
const users = adminDB.collection("users");

export async function GET(req: NextRequest) {
  const denied = await centralAccess(req);
  if (denied) return denied;
  try {
    const [profiles, plans, projects, catalog, saved, legacy] = await Promise.all([
      users.get(), resources.get(), projectCatalog(), readCatalog(),
      adminDB.collection("central_plans").select("cards").get(),
      adminDB.collection("project_charters").select("deliverables").get(),
    ]);
    const work: OwnedWork[] = catalog.items.flatMap(item => item.activities.flatMap(activity =>
      [activity, ...activity.subtasks].flatMap(task => task.ownerRoles?.length ? [{
        id: task.id, deliverableId: item.id, deliverable: item.name, activity: activity.name,
        ...(task !== activity ? { subtask: task.name } : {}), roles: task.ownerRoles,
      }] : []),
    ));
    const idsByName = new Map<string, string[]>();
    for (const item of catalog.items) {
      idsByName.set(item.name, [...(idsByName.get(item.name) ?? []), item.id]);
    }
    const includedIds = (entries: { deliverableId?: string; name: string }[]) => [...new Set(entries.flatMap(entry => {
      if (entry.deliverableId) return [entry.deliverableId];
      const ids = idsByName.get(entry.name);
      return ids?.length === 1 ? ids : [];
    }))];
    const savedByCode = new Map(saved.docs.map(doc => [doc.id, doc.get("cards")]));
    const legacyByCode = new Map(legacy.docs.map(doc => [doc.id, doc.get("deliverables")]));
    const deliverablesByProject = Object.fromEntries(projects.flatMap(({ code }) => {
      const cards = savedByCode.get(code);
      if (Array.isArray(cards)) return [[code, includedIds(cards)]];
      const old = legacyByCode.get(code);
      const included = Array.isArray(old) ? old.filter(item => item.placements?.length) : [];
      return included.length ? [[code, includedIds(included)]] : [];
    }));
    const codes = new Set(projects.map(project => project.code));
    return NextResponse.json({
      work, deliverablesByProject,
      members: profiles.docs.map(doc => {
        const user = doc.data();
        return {
          id: doc.id,
          name: user.displayName || [user.nombre, user.apellido].filter(Boolean).join(" ") || user.email || user.correo || doc.id,
          teams: memberTeams(user.centralTeams),
        };
      }),
      plans: Object.fromEntries(plans.docs.filter(doc => codes.has(doc.id)).map(doc => [doc.id, doc.data()])),
    });
  } catch (error) {
    return centralError(error);
  }
}

export async function POST(req: NextRequest) {
  const denied = await centralAccess(req);
  if (denied) return denied;
  try {
    const input = record(await req.json().catch(() => null));
    const code = input.code;
    if (typeof code !== "string" || code === "OTRO" || !(await projectCatalog()).some(project => project.code === code)) {
      throw new InvalidInput("Proyecto inválido.");
    }
    const expected = version(input.version);
    const ids = new Set<string>();
    const positions = list(input.positions, 150).map(raw => {
      const { id: rawId, title: rawTitle, team, userId } = record(raw);
      const id = identifier(rawId);
      const title = typeof rawTitle === "string" ? rawTitle.trim() : "";
      if (ids.has(id) || !title || title.length > 120 || (team !== "" && !TEAMS.includes(team as Team)) ||
        typeof userId !== "string" || userId.length > 128 || userId.includes("/") || userId === "." || userId === "..") {
        throw new InvalidInput("Revisa el nombre, equipo y responsable de cada puesto.");
      }
      ids.add(id);
      return { id, title, team: team as Team | "", userId };
    });
    const next: ResourcePlan = { version: expected + 1, positions };
    const ref = resources.doc(code);
    await adminDB.runTransaction(async tx => {
      const current = (await tx.get(ref)).data() as ResourcePlan | undefined;
      if ((current?.version ?? 0) !== expected) throw new StaleVersion();
      const previous = new Map(current?.positions.map(position => [position.id, position]));
      const newAssignments = positions.filter(position => {
        const old = previous.get(position.id);
        return position.userId && (old?.userId !== position.userId || old.team !== position.team);
      });
      const assignedIds = [...new Set(newAssignments.map(position => position.userId))];
      const profiles = assignedIds.length ? await tx.getAll(...assignedIds.map(id => users.doc(id))) : [];
      const byId = new Map(profiles.map(doc => [doc.id, memberTeams(doc.get("centralTeams"))]));
      if (newAssignments.some(position => !byId.has(position.userId) || (position.team !== "" && !byId.get(position.userId)?.includes(position.team)))) {
        throw new InvalidInput("Selecciona un usuario existente que pertenezca al equipo indicado, si aplica.");
      }
      tx.set(ref, next);
    });
    return NextResponse.json(next);
  } catch (error) {
    return centralError(error);
  }
}
