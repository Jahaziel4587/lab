import { DEPARTMENTS, MILESTONES, PHASES, type Charter, type Deliverable } from "./model";

export class InvalidCharter extends Error {}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new InvalidCharter("Datos del Charter inválidos.");
  }
  return value as Record<string, unknown>;
}

function field(value: unknown, limit: number, label: string, required = false) {
  if (typeof value !== "string" || value.length > limit || (required && !value.trim())) {
    throw new InvalidCharter(`Revisa el campo ${label} (máximo ${limit} caracteres).`);
  }
  return value.trim();
}

function phase(value: unknown) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > PHASES.length) {
    throw new InvalidCharter("Selecciona una fase válida.");
  }
  return value;
}

function choice<T extends string>(value: unknown, options: readonly T[], label: string) {
  const match = options.find(option => option === value);
  if (!match) throw new InvalidCharter(`Selecciona ${label}.`);
  return match;
}

export function parseSave(value: unknown) {
  const data = object(value);
  const raw = object(data.charter);
  const version = raw.version;
  if (typeof version !== "number" || !Number.isSafeInteger(version) || version < 0) {
    throw new InvalidCharter("Versión del Charter inválida.");
  }
  if (!Array.isArray(raw.deliverables) || raw.deliverables.length > 200) {
    throw new InvalidCharter("Se permiten hasta 200 entregables por Charter.");
  }
  const ids = new Set<string>();
  function uniqueId(value: unknown) {
    const id = field(value, 80, "identificador", true);
    if (ids.has(id)) throw new InvalidCharter("Hay identificadores duplicados.");
    ids.add(id);
    return id;
  }
  const deliverables = raw.deliverables.map((value): Deliverable => {
    const d = object(value);
    if (!Array.isArray(d.placements) || d.placements.length < 1 || d.placements.length > 15) {
      throw new InvalidCharter("Cada entregable debe tener entre 1 y 15 hitos.");
    }
    return {
      id: uniqueId(d.id),
      name: field(d.name, 160, "entregable", true),
      owner: field(d.owner, 120, "responsable"),
      department: choice(d.department, DEPARTMENTS, "un departamento"),
      placements: d.placements.map(value => {
        const p = object(value);
        if (typeof p.completed !== "boolean") throw new InvalidCharter("Estado de hito inválido.");
        return {
          id: uniqueId(p.id),
          phase: phase(p.phase),
          milestone: choice(p.milestone, MILESTONES, "un tipo de hito"),
          completed: p.completed,
        };
      }),
    };
  });
  const charter: Charter = {
    version,
    phase: phase(raw.phase),
    scope: field(raw.scope, 5000, "alcance", true),
    team: field(raw.team, 5000, "equipo y responsabilidades", true),
    deliverables,
  };
  if (Buffer.byteLength(JSON.stringify(charter), "utf8") > 700_000) {
    throw new InvalidCharter("El Charter excede el tamaño máximo.");
  }
  return {
    charter,
    kind: version === 0 ? "Inicial" as const : choice(data.kind, ["Operacional", "Desarrollo"] as const, "el tipo de cambio"),
    reason: field(data.reason, 600, "motivo del cambio", version > 0 || charter.phase > 1),
    review: field(data.review, 600, "referencia del Design Review"),
  };
}
