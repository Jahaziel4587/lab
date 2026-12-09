import { TEAMS, type Team } from "./model";

export type CentralProject = { code: string; name: string };
export type Member = { id: string; name: string; teams: Team[] };
export type Position = { id: string; title: string; team: Team; userId: string };
export type ResourcePlan = { version: number; positions: Position[] };

export function memberTeams(value: unknown): Team[] {
  return Array.isArray(value) ? TEAMS.filter(team => value.includes(team)) : [];
}
