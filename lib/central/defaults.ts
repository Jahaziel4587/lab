import { TEAMS, type Catalog, type Team } from "./model";

const [pm, design, testing, quality, manufacturing, validation] = TEAMS;

const groups: [number, Team, string[]][] = [
  [1, pm, ["Project Charter", "PRD", "Risk Management Plan", "UN/DI Matrix", "Design Risk Management", "DTM", "V&V Plan"]],
  [1, design, ["Concepts/Sketches", "Prototypes", "Concept Tests"]],
  [2, pm, ["BOM", "Update DTM"]],
  [2, design, ["Device SPECs", "Packaging SPECs", "Labelling SPECs", "IFU"]],
  [2, testing, ["V&V Testing Plan", "V&V Protocols", "Screening V&V Tests and Reports"]],
  [2, quality, ["Supplier Evaluations / AVL"]],
  [3, pm, ["Design Transfer Plan", "MSOP", "Process Freeze"]],
  [3, design, ["Process Design"]],
  [3, quality, ["Incoming WI and QCIs", "Quality Plan", "Process WI and QCIs", "DMR Index", "Pilot Production (DHRs)"]],
  [3, manufacturing, ["pFMEA", "Process Work Instructions", "Screening Runs", "Pilot Production (LHRs)"]],
  [3, validation, ["Master Validation Plan", "IQ, OQ Equipment", "PQ Equipment", "Process Validation Report"]],
  [4, pm, ["Preclinical / Clinical Study Trials", "Risk Management Report", "Risk/Benefit Analysis"]],
  [4, testing, ["Verification Protocols", "Verification Reports", "Validation Protocols", "Validation Reports"]],
  [5, pm, ["Design History File (DHF)", "Design Transfer Report", "PMS Plan", "Technical File / Dossier"]],
  [5, quality, ["Device Master Record"]],
  [5, manufacturing, ["Authority Clearance Letter"]],
];

export const defaultCatalog: Catalog = {
  version: 0,
  items: groups.flatMap(([phase, team, names]) => names.map((name, index) => ({
    id: `default-${phase}-${TEAMS.indexOf(team)}-${index + 1}`,
    name, phase, team, activities: [],
  }))),
};
