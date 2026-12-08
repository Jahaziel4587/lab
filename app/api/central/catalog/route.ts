import { NextRequest, NextResponse } from "next/server";
import { adminDB } from "@/lib/firebaseAdmin";
import {
  catalogRef, centralAccess, centralError, enforceSize, list, location, readCatalog,
  record, StaleVersion, taskParser, version,
} from "@/lib/central/server";
import type { Catalog } from "@/lib/central/model";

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
    const items = list(input.items, 200).map(raw => {
      const item = record(raw);
      return {
        ...task(item), ...location(item),
        activities: list(item.activities, 100).map(raw => {
          const activity = record(raw);
          return {
            ...task(activity),
            subtasks: list(activity.subtasks, 100).map(raw => task(record(raw))),
          };
        }),
      };
    });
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
