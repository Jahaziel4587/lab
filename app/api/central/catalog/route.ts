import { NextRequest, NextResponse } from "next/server";
import { adminDB } from "@/lib/firebaseAdmin";
import {
  catalogRef, centralAccess, centralError, enforceSize, identifier, InvalidInput, list, location, readCatalog,
  record, StaleVersion, taskParser, version,
} from "@/lib/central/server";
import { roleKey } from "@/lib/central/resources";
import { DEPENDENCY_TYPES, type Catalog, type Dependency } from "@/lib/central/model";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const denied = await centralAccess(req);
  if (denied) return denied;
  try {
    return NextResponse.json(await readCatalog());
  } catch (error) {
    return centralError(error);
  }
}

export async function POST(req: NextRequest) {
  const denied = await centralAccess(req);
  if (denied) return denied;
  try {
    const input = record(await req.json().catch(() => null));
    const expected = version(input.version);
    const task = taskParser();
    function ownedTask(entry: Record<string, unknown>) {
      const roles = new Map<string, string>();
      for (const raw of list(entry.ownerRoles ?? [], 50)) {
        const title = typeof raw === "string" ? raw.trim().replace(/\s+/g, " ") : "";
        if (!title || title.length > 120) throw new InvalidInput("Escribe un puesto responsable válido.");
        roles.set(roleKey(title), title);
      }
      return { ...task(entry), ownerRoles: [...roles.values()] };
    }
    const items = list(input.items, 200).map(raw => {
      const item = record(raw);
      const rawDependencies = item.dependencies ?? (item.dependency ? [item.dependency] : []);
      const dependencies = list(rawDependencies, 199).map((raw): Dependency => {
        const dependency = record(raw);
        const type = DEPENDENCY_TYPES.find(type => type === dependency.type);
        if (!type) throw new InvalidInput("Selecciona un tipo de relación válido.");
        return { deliverableId: identifier(dependency.deliverableId), type };
      });
      return {
        ...task(item), ...location(item),
        dependencies,
        activities: list(item.activities, 100).map(raw => {
          const activity = record(raw);
          return {
            ...ownedTask(activity),
            subtasks: list(activity.subtasks, 100).map(raw => ownedTask(record(raw))),
          };
        }),
      };
    });
    const ids = new Set(items.map(item => item.id));
    for (const { id, dependencies } of items) {
      const targets = new Set<string>();
      for (const { deliverableId } of dependencies) {
        if (deliverableId === id || !ids.has(deliverableId)) {
          throw new InvalidInput("La relación debe apuntar a otro entregable del catálogo.");
        }
        if (targets.has(deliverableId)) throw new InvalidInput("Cada entregable de referencia puede aparecer una sola vez.");
        targets.add(deliverableId);
      }
    }
    const next: Catalog = { version: expected + 1, items };
    enforceSize(next);
    await adminDB.runTransaction(async transaction => {
      const current = (await transaction.get(catalogRef)).get("version") ?? 0;
      if (current !== expected) throw new StaleVersion();
      transaction.set(catalogRef, next);
    });
    return NextResponse.json(next);
  } catch (error) {
    return centralError(error);
  }
}
