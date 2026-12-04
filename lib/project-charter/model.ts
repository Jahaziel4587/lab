export const PHASES = [
  "Planning / Concept",
  "Development",
  "Pilot Production",
  "Verification & Validation",
  "Product Release",
] as const;

export const DEPARTMENTS = [
  "Project Management",
  "Diseño / Ingeniería",
  "Testing",
  "Calidad",
  "Producción",
  "Validación",
  "Prototipado",
] as const;

export const MILESTONES = ["Draft", "Actualización", "Final"] as const;

export type Placement = {
  id: string;
  phase: number;
  milestone: typeof MILESTONES[number];
  completed: boolean;
};

export type Deliverable = {
  id: string;
  name: string;
  department: typeof DEPARTMENTS[number];
  owner: string;
  placements: Placement[];
};

export type Charter = {
  scope: string;
  team: string;
  phase: number;
  deliverables: Deliverable[];
  version: number;
};

export const emptyCharter: Charter = {
  scope: "",
  team: "",
  phase: 1,
  deliverables: [],
  version: 0,
};

export type Change = {
  version: number;
  at: string;
  actor: string;
  kind: "Inicial" | "Operacional" | "Desarrollo";
  reason: string;
  fromPhase: number | null;
  toPhase: number;
  review: string;
};
