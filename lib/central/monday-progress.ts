export type ProgressTask = { key: string; name: string; owner: string; teams: string[]; done: boolean; confirmed: boolean };
export type ProgressGroup = {
  id: string; name: string; phase: number;
  dependsOn: { name: string; type: string; pending: boolean; owners: string[] }[];
  tasks: ProgressTask[];
};
