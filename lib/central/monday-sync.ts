import { createHash } from "node:crypto";
import { adminDB } from "@/lib/firebaseAdmin";
import { MondayRequestError, mondayRequest } from "@/lib/monday/client";
import type { Card, Deliverable } from "./model";
import type { ProgressGroup, ProgressTask } from "./monday-progress";
import { roleKey } from "./resources";
import { InvalidInput } from "./server";

type Entry = { kind: "group" | "item" | "subitem"; key: string; name: string; parent?: string };
type Link = { key: string; startedAt: number; id?: string; fingerprint: string };
const keyOf = (...parts: string[]) => createHash("sha256").update(JSON.stringify(parts)).digest("hex");

export function phaseEntries(cards: Card[], catalog: Deliverable[], phase: number): Entry[] {
  const byId = new Map(catalog.map(item => [item.id, item]));
  return cards.filter(card => card.phase === phase).flatMap((card): Entry[] => {
    const matches = card.deliverableId ? [] : catalog.filter(item => item.name === card.name);
    const deliverable = card.deliverableId ? byId.get(card.deliverableId) : matches.length === 1 ? matches[0] : undefined;
    if (!deliverable) throw new InvalidInput(`No se encontró «${card.name}» en el catálogo de entregables.`);
    const group = keyOf(String(phase), card.id);
    return [
      { kind: "group", key: group, name: `${card.name}${card.draft ? " (Draft)" : ""}` },
      ...deliverable.activities.flatMap((activity): Entry[] => {
        const key = keyOf(group, activity.id);
        return [
          { kind: "item", key, name: activity.name, parent: group },
          ...activity.subtasks.map(task => ({
            kind: "subitem" as const, key: keyOf(key, task.id), name: task.name, parent: key,
          })),
        ];
      }),
    ];
  });
}

const mutations = {
  group: `mutation ($board: ID!, $name: String!) {
    created: create_group(board_id: $board, group_name: $name) { id }
  }`,
  item: `mutation ($board: ID!, $parent: String!, $name: String!) {
    created: create_item(board_id: $board, group_id: $parent, item_name: $name) { id }
  }`,
  subitem: `mutation ($parent: ID!, $name: String!) {
    created: create_subitem(parent_item_id: $parent, item_name: $name) { id }
  }`,
};

export class MondaySyncError extends Error {}

function syncFailure(error: unknown, stage: string) {
  if (error instanceof MondayRequestError) {
    const request = typeof error.requestId === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(error.requestId)
      ? ` Referencia de Monday: ${error.requestId}.` : "";
    if ([401, 403].includes(error.status)) {
      return new MondaySyncError(`${stage}: Monday rechazó el acceso de la cuenta de integración. Revisa su acceso al tablero.${request}`);
    }
    if (error.status === 429) {
      return new MondaySyncError(`${stage}: Monday aplicó un límite de solicitudes. Espera un momento y vuelve a verificar.${request}`);
    }
    const detail = error.message.replace(/[\x00-\x1f\x7f]+/g, " ").slice(0, 350);
    return new MondaySyncError(`${stage}: ${detail}${request}`);
  }
  if (error instanceof Error && ["TimeoutError", "AbortError", "TypeError"].includes(error.name)) {
    return new MondaySyncError(`${stage}: no llegó una respuesta de Monday. Vuelve a verificar para retomar el envío.`);
  }
  return error;
}

export async function sendPhase(code: string, board: string, entries: Entry[]) {
  if (!entries.length) return { created: 0, remaining: 0 };
  const collection = adminDB.collection("central_monday_sync").doc(code).collection("boards").doc(board).collection("entries");
  const saved = await collection.select("id").get();
  const known = new Map(saved.docs.flatMap(doc => {
    const id = doc.get("id");
    return typeof id === "string" ? [[doc.id, id] as const] : [];
  }));
  const missing = entries.filter(entry => !known.has(entry.key));
  if (!missing.length) return { created: 0, remaining: 0 };
  const result = await mondayRequest<{ boards: { id: string; groups: { id: string; title: string }[] }[] }>(
    "query ($board: ID!) { boards(ids: [$board], hierarchy_types: [classic, multi_level]) { id groups { id title } } }",
    { board }, { signal: AbortSignal.timeout(12000) },
  ).catch(error => { throw syncFailure(error, "Al consultar el tablero"); });
  const remoteBoard = result.boards.find(item => item.id === board);
  if (!remoteBoard) throw new InvalidInput("La cuenta de integración no tiene acceso al tablero configurado.");

  let created = 0;
  for (const entry of missing.slice(0, 6)) {
    const parent = entry.parent ? known.get(entry.parent) : undefined;
    if (entry.parent && !parent) throw new Error("Falta el vínculo al elemento padre.");
    const ref = collection.doc(entry.key);
    const fingerprint = keyOf(entry.kind, parent ?? "", entry.name);
    const link = await adminDB.runTransaction(async tx => {
      const previous = (await tx.get(ref)).data() as Link | undefined;
      if (previous?.id) return previous;
      if (previous) {
        if (previous.fingerprint !== fingerprint || Date.now() - previous.startedAt >= 25 * 60_000) {
          throw new InvalidInput(`Revisa «${entry.name}» en Monday: quedó un envío sin confirmar. No se repetirá automáticamente.`);
        }
        return previous;
      }
      if (entry.kind === "group" && remoteBoard.groups.some(group => group.title.trim().toLowerCase() === entry.name.trim().toLowerCase())) {
        throw new InvalidInput(`Ya existe un grupo llamado «${entry.name}» en el tablero. Revisa si corresponde a una fase anterior antes de reenviar.`);
      }
      const pending: Link = { key: keyOf(code, board, entry.key), startedAt: Date.now(), fingerprint };
      tx.create(ref, pending);
      return pending;
    });
    if (link.id) {
      known.set(entry.key, link.id);
      continue;
    }
    const variables = {
      name: entry.name,
      ...(entry.kind !== "subitem" ? { board } : {}),
      ...(parent ? { parent } : {}),
    };
    const label = { group: "grupo", item: "actividad", subitem: "subactividad" }[entry.kind];
    const stage = `Al crear ${label} «${entry.name}»`;
    const { created: remote } = await mondayRequest<{ created: { id: string } }>(
      mutations[entry.kind], variables, { idempotencyKey: link.key, signal: AbortSignal.timeout(6500) },
    ).catch(error => { throw syncFailure(error, stage); });
    if (!remote?.id) throw new MondaySyncError(`${stage}: Monday respondió sin un ID. El envío quedó pendiente de confirmación.`);
    const id = String(remote.id);
    await ref.update({ id });
    known.set(entry.key, id);
    created++;
  }
  return { created, remaining: entries.filter(entry => !known.has(entry.key)).length };
}

export async function readProgress(
  code: string, board: string, columns: { status?: string; team?: string; owner?: string },
  cards: Card[], catalog: Deliverable[], teamsByRole: Map<string, string[]>,
) {
  if (!columns.status) throw new InvalidInput("Configura la columna Estado en Operacional → Monday.");
  const links = await adminDB.collection("central_monday_sync").doc(code).collection("boards").doc(board)
    .collection("entries").select("id").get();
  const byKey = new Map(links.docs.map(doc => [doc.id, doc.get("id") as string | undefined]));
  const definitions = new Map(catalog.map(item => [item.id, item]));
  const groups = cards.map(card => {
    const matches = card.deliverableId ? [] : catalog.filter(item => item.name === card.name);
    const definition = card.deliverableId ? definitions.get(card.deliverableId) : matches.length === 1 ? matches[0] : undefined;
    const group = keyOf(String(card.phase), card.id);
    return { card, definition, tasks: (definition?.activities ?? []).flatMap(activity => {
      const key = keyOf(group, activity.id);
      return [
        { key, name: activity.name, roles: activity.ownerRoles },
        ...activity.subtasks.map(task => ({ key: keyOf(key, task.id), name: `${activity.name} › ${task.name}`, roles: task.ownerRoles })),
      ];
    }) };
  });
  const remoteIds = [...new Set(groups.flatMap(group => group.tasks.flatMap(task => {
    const id = byKey.get(task.key);
    return id ? [id] : [];
  })))];
  type RemoteColumn = { id: string; text?: string; is_done?: boolean; column: { title: string; type: string } };
  const remote = new Map<string, RemoteColumn[]>();
  let statusTitle: string | undefined;
  let teamTitle: string | undefined;
  let ownerTitle: string | undefined;
  if (remoteIds.length) {
    const boardInfo = await mondayRequest<{ boards: { columns: { id: string; title: string; type: string }[] }[] }>(
      "query ($board: ID!) { boards(ids: [$board], hierarchy_types: [classic, multi_level]) { columns { id title type } } }",
      { board }, { signal: AbortSignal.timeout(6000) },
    );
    const fields = boardInfo.boards[0]?.columns;
    statusTitle = fields?.find(field => field.id === columns.status && field.type === "status")?.title;
    if (!statusTitle) throw new InvalidInput("El ID de Estado no corresponde a una columna de estado del tablero.");
    teamTitle = fields?.find(field => field.id === columns.team)?.title;
    ownerTitle = fields?.find(field => field.id === columns.owner && field.type === "people")?.title;
    for (let offset = 0; offset < remoteIds.length; offset += 50) {
      const { items } = await mondayRequest<{ items: { id: string; column_values: RemoteColumn[] }[] }>(
        `query ($ids: [ID!]) {
          items(ids: $ids, exclude_nonactive: false) {
            id
            column_values(capabilities: [CALCULATED]) {
              id
              text
              column { title type }
              ... on StatusValue { is_done }
            }
          }
        }`, { ids: remoteIds.slice(offset, offset + 50) }, { signal: AbortSignal.timeout(6500) },
      );
      items.forEach(item => remote.set(item.id, item.column_values));
    }
  }
  function field(values: RemoteColumn[], id?: string, title?: string, status = false) {
    const matches = values.filter(value => !status || value.column.type === "status");
    const sameTitle = title ? matches.filter(value => value.column.title === title) : [];
    return matches.find(value => value.id === id) ?? (sameTitle.length === 1 ? sameTitle[0] : undefined);
  }
  const progress = groups.map(({ card, tasks, definition }) => ({
    id: card.id, name: card.name, phase: card.phase, definition,
    tasks: tasks.map((task): ProgressTask => {
      const values = remote.get(byKey.get(task.key) ?? "") ?? [];
      const status = field(values, columns.status, statusTitle, true);
      const mondayTeam = field(values, columns.team, teamTitle)?.text?.trim();
      const assignedTeams = [...new Set((task.roles ?? []).flatMap(role => teamsByRole.get(roleKey(role)) ?? []))];
      return {
        key: task.key, name: task.name, owner: field(values, columns.owner, ownerTitle)?.text?.trim() || "",
        teams: mondayTeam ? [mondayTeam] : assignedTeams.length ? assignedTeams : [card.team],
        done: status?.is_done === true, confirmed: typeof status?.is_done === "boolean",
      };
    }),
  }));
  const byDeliverable = new Map<string, typeof progress>();
  for (const group of progress) {
    if (!group.definition) continue;
    const id = group.definition.id;
    byDeliverable.set(id, [...(byDeliverable.get(id) ?? []), group]);
  }
  const ordered: ProgressGroup[] = [];
  const seen = new Set<string>();
  function visit(group: typeof progress[number]) {
    if (seen.has(group.id)) return;
    seen.add(group.id);
    const dependsOn = (group.definition?.dependencies ?? []).flatMap(dependency => {
      const matches = (byDeliverable.get(dependency.deliverableId) ?? []).filter(candidate => candidate.phase <= group.phase);
      const latestPhase = Math.max(...matches.map(candidate => candidate.phase));
      return matches.filter(candidate => candidate.phase === latestPhase).map(candidate => ({ candidate, type: dependency.type }));
    });
    dependsOn.filter(({ candidate }) => candidate.phase === group.phase).forEach(({ candidate }) => visit(candidate));
    ordered.push({
      id: group.id, name: group.name, phase: group.phase, tasks: group.tasks,
      dependsOn: dependsOn.map(({ candidate, type }) => ({
        name: candidate.name, type, pending: type === "Finish-To-Start" && candidate.tasks.some(task => !task.done),
        owners: [...new Set(candidate.tasks.filter(task => !task.done && task.owner).map(task => task.owner))],
      })),
    });
  }
  [...progress].sort((a, b) => a.phase - b.phase).forEach(visit);
  return ordered;
}
