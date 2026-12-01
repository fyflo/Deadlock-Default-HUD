import { apiV2 } from "./api";

export type MatchTeam = {
  id?: string;
  name?: string;
  shortName?: string;
  logo?: any;
};

export type Match = {
  id?: string;
  left?: MatchTeam;
  right?: MatchTeam;
  reverseSides?: boolean;
  swappedTeams?: boolean;
  [key: string]: any;
} | null;

const api = {
  match: {
    getCurrent: async (): Promise<Match> => apiV2("match/current"),
  },
};

export default api;
