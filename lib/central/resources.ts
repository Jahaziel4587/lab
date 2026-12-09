import { TEAMS, type Team } from "./model";

export type CentralProject = { code: string; name: string };
export type Member = { id: string; name: string; teams: Team[] };
export type Position = { id: string; title: string; team: Team | ""; userId: string };
export type ResourcePlan = { version: number; positions: Position[] };

export function memberTeams(value: unknown): Team[] {
  return Array.isArray(value) ? TEAMS.filter(team => value.includes(team)) : [];
}

export const positionOptions: { title: string; team?: Team }[] = [
  { title: "Project Manager", team: "Project Management" },
  { title: "Development Engineer", team: "Diseño / Ingeniería" },
  { title: "Product Development Engineer", team: "Diseño / Ingeniería" },
  { title: "Packaging Engineer", team: "Diseño / Ingeniería" },
  { title: "Engineering Leader", team: "Diseño / Ingeniería" },
  { title: "Quality Engineer", team: "Calidad" },
  { title: "QA/QC", team: "Calidad" },
  { title: "QA", team: "Calidad" },
  { title: "Quality Assurance", team: "Calidad" },
  { title: "Quality Assurance Manager", team: "Calidad" },
  { title: "Quality Control", team: "Calidad" },
  { title: "Production and Process Engineer", team: "Producción" },
  { title: "Production Manager", team: "Producción" },
  { title: "Independent Reviewer" },
  { title: "Advisor / Independent Reviewer" },
  { title: "Projects" },
  { title: "Sponsor" },
  { title: "Sponsor / Client" },
  { title: "Sponsor / Client / Specification Developer" },
  { title: "Project Leader / Client" },
  { title: "Clinical Consultant" },
  { title: "RA Leader" },
  { title: "Sterilization / Biocompatibility SME" },
];

export function roleKey(title: string) {
  return title.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

export type OwnedWork = {
  id: string;
  deliverableId: string;
  deliverable: string;
  activity: string;
  subtask?: string;
  roles: string[];
};

export function workForRole(work: OwnedWork[], title: string, included?: ReadonlySet<string>) {
  const key = roleKey(title);
  return work.filter(task => (!included || included.has(task.deliverableId)) && task.roles.some(role => roleKey(role) === key));
}
