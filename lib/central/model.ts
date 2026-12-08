export const PHASES = ["Planning / Concept", "Development", "Pilot Production", "V&V", "Release"] as const;
export const TEAMS = [
  "Project Management", "Diseño / Ingeniería", "Testing", "Calidad", "Producción", "Validación", "Prototipado",
] as const;

export type Team = typeof TEAMS[number];
export type Task = { id: string; name: string };
export type Activity = Task & { subtasks: Task[] };
export type Deliverable = Task & { phase: number; team: Team; activities: Activity[] };
export type Card = Task & { phase: number; team: Team; draft: boolean; deliverableId?: string };
export type Catalog = { version: number; items: Deliverable[] };
export type Plan = { version: number; cards: Card[] };

export function planFromCatalog(catalog: Catalog): Card[] {
  return catalog.items.map(({ id, name, phase, team }) => ({
    id, deliverableId: id, name, phase, team, draft: false,
  }));
}

export function moveCard(cards: Card[], id: string, phase: number, team: Team, beforeId?: string) {
  const card = cards.find(item => item.id === id);
  if (!card || id === beforeId) return cards;
  const remaining = cards.filter(item => item.id !== id);
  const index = beforeId ? remaining.findIndex(item => item.id === beforeId) : -1;
  remaining.splice(index < 0 ? remaining.length : index, 0, { ...card, phase, team });
  return remaining;
}
