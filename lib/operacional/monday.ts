export const mondayColumns = {
  team: "Equipo",
  owner: "Responsable",
  workdoc: "Documento de trabajo",
  status: "Estado",
  dueDate: "Fecha de entrega",
  timeline: "Cronograma",
  priority: "Prioridad",
  laborHours: "Horas de trabajo",
  stakeholders: "Stakeholders",
} as const;

export type MondayConfig = {
  version: number;
  boardId: string;
  columns: Partial<Record<keyof typeof mondayColumns, string>>;
};

export function emptyMondayConfig(): MondayConfig {
  return { version: 0, boardId: "", columns: {} };
}

export const isBoardId = (value: string) => /^[1-9]\d{0,24}$/.test(value);

export function mondayBoardQuery(boardId: string) {
  const id = isBoardId(boardId.trim()) ? boardId.trim() : "1234567890";
  return `query {
  boards(ids: ["${id}"]) {
    id
    name
    groups { id title }
    columns { id title type }
  }
}`;
}

export type MondayColumnKey = keyof typeof mondayColumns;
export type ImportedMondayColumn = { id: string; title: string; type: string };
export type ImportedMondayBoard = { id: string; name: string; columns: ImportedMondayColumn[] };

const definitions: Record<MondayColumnKey, { types: string[]; titles: string[]; uniqueType?: boolean }> = {
  team: { types: ["team", "dropdown", "status", "text", "people"], titles: ["team", "equipo", "department", "departamento"] },
  owner: { types: ["people"], titles: ["person", "people", "owner", "responsable", "asignado", "persona", "personas", "assignee"] },
  workdoc: { types: ["doc"], titles: ["workdoc", "workdoc de monday", "documento de trabajo"], uniqueType: true },
  status: { types: ["status"], titles: ["status", "estado", "estatus"] },
  dueDate: { types: ["date"], titles: ["fecha", "fecha de entrega", "date", "due date", "deadline", "fecha limite"] },
  timeline: { types: ["timeline"], titles: ["timeline", "cronograma", "schedule", "calendario"], uniqueType: true },
  priority: { types: ["status", "dropdown"], titles: ["priority", "prioridad"] },
  laborHours: { types: ["time_tracking", "numbers"], titles: ["labor hours", "horas de trabajo", "seguimiento del tiempo", "time tracking"] },
  stakeholders: { types: ["people"], titles: ["stakeholder", "stakeholders", "interesados", "partes interesadas"] },
};

function object(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

export function importMondayBoard(json: string, expectedId: string): ImportedMondayBoard {
  let response: Record<string, unknown> | undefined;
  try { response = object(JSON.parse(json)); }
  catch { throw new Error("Pega el JSON completo que muestra el API Playground."); }
  if (Array.isArray(response?.errors) && response.errors.length) throw new Error("Monday devolvió errores. Revisa la consulta y vuelve a copiar la respuesta.");
  const raw = object(response?.data)?.boards;
  if (!Array.isArray(raw) || !raw.length) throw new Error("La respuesta no trae un tablero en data.boards.");
  const boards = raw.map(object).filter(board => board !== undefined);
  const idOf = (board: Record<string, unknown>) => typeof board.id === "string" || Number.isSafeInteger(board.id) ? String(board.id) : "";
  const expected = expectedId.trim();
  const board = expected ? boards.find(value => idOf(value) === expected) : boards.length === 1 ? boards[0] : undefined;
  if (!board) throw new Error(expected ? "El JSON no corresponde al ID del tablero indicado." : "Indica el ID del tablero cuando el JSON contiene varios.");
  const id = idOf(board);
  if (!isBoardId(id) || !Array.isArray(board.columns)) throw new Error("La respuesta debe incluir id y columns del tablero.");
  const ids = new Set<string>();
  const columns = board.columns.map((raw: unknown): ImportedMondayColumn => {
    const value = object(raw);
    if (!value || typeof value.id !== "string" || !/^[a-zA-Z0-9_-]{1,120}$/.test(value.id) ||
        typeof value.title !== "string" || typeof value.type !== "string" || ids.has(value.id)) {
      throw new Error("La consulta debe devolver id, title y type válidos para cada columna.");
    }
    ids.add(value.id);
    return { id: value.id, title: value.title, type: value.type };
  });
  return { id, name: typeof board.name === "string" ? board.name : id, columns };
}

export function matchingMondayColumns(board: ImportedMondayBoard, key: MondayColumnKey) {
  return board.columns.filter(column => definitions[key].types.includes(column.type));
}

function normalizeTitle(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function suggestMondayColumns(board: ImportedMondayBoard, existing: MondayConfig["columns"]) {
  const selected: MondayConfig["columns"] = {};
  const used = new Set<string>();
  const keys = Object.keys(mondayColumns) as MondayColumnKey[];
  for (const key of keys) {
    const id = existing[key];
    if (id && !used.has(id) && matchingMondayColumns(board, key).some(column => column.id === id)) {
      selected[key] = id;
      used.add(id);
    }
  }
  for (const key of keys) {
    if (selected[key]) continue;
    const candidates = matchingMondayColumns(board, key);
    const exact = candidates.filter(column => definitions[key].titles.includes(normalizeTitle(column.title)));
    const match = exact.length === 1 ? exact[0] : exact.length === 0 && candidates.length === 1 && definitions[key].uniqueType ? candidates[0] : undefined;
    if (match && !used.has(match.id)) {
      selected[key] = match.id;
      used.add(match.id);
    }
  }
  return selected;
}
