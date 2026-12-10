import { PHASES } from "@/lib/central/model";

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
  groupIds: string[];
  columns: Partial<Record<keyof typeof mondayColumns, string>>;
};

export function emptyMondayConfig(): MondayConfig {
  return { version: 0, boardId: "", groupIds: PHASES.map(() => ""), columns: {} };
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
