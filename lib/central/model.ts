export const PHASES = ["Planning / Concept", "Development", "Pilot Production", "V&V", "Release"] as const;
export const TEAMS = [
  "Project Management", "Diseño / Ingeniería", "Testing", "Calidad", "Producción", "Validación",
] as const;

export const DEPENDENCY_TYPES = ["Finish-To-Start", "Start-To-Start", "Finish-To-Finish", "Start-To-Finish"] as const;
export type Dependency = { deliverableId: string; type: typeof DEPENDENCY_TYPES[number] };

export type Team = typeof TEAMS[number];
export type Task = { id: string; name: string };
export type OwnedTask = Task & { ownerRoles?: string[] };
export type Activity = OwnedTask & { subtasks: OwnedTask[] };
type Assignment = { phase: number; team: Team; collaborators?: Team[] };
export type Deliverable = Task & Assignment & { activities: Activity[]; dependencies?: Dependency[] };
export type Card = Task & Assignment & { draft: boolean; deliverableId?: string };
export type Catalog = { version: number; items: Deliverable[] };
export type Plan = { version: number; cards: Card[] };

export function normalizeTeam(team: Team | "Prototipado"): Team {
  return team === "Prototipado" ? "Diseño / Ingeniería" : team;
}

export function planFromCatalog(catalog: Catalog): Card[] {
  return catalog.items.map(({ id, name, phase, team, collaborators }) => ({
    id, deliverableId: id, name, phase, team, draft: false,
    ...(collaborators?.length ? { collaborators } : {}),
  }));
}

export function moveCard(cards: Card[], id: string, phase: number, team: Team, beforeId?: string) {
  const card = cards.find(item => item.id === id);
  if (!card || id === beforeId) return cards;
  const remaining = cards.filter(item => item.id !== id);
  const index = beforeId ? remaining.findIndex(item => item.id === beforeId) : -1;
  const collaborators = card.collaborators?.map(value => value === team ? card.team : value);
  remaining.splice(index < 0 ? remaining.length : index, 0, {
    ...card, phase, team, ...(collaborators?.length ? { collaborators } : {}),
  });
  return remaining;
}
