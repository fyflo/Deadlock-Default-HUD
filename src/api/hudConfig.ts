export type TeamSide = "left" | "right";

// Number of nickname slots per team in the match bar players block.
export const MATCH_BAR_PLAYERS_PER_TEAM = 6;

// Nicknames configured via the HUD settings "Match bar players" section.
// Keys are `left_1..left_6` / `right_1..right_6`.
export type MatchBarPlayers = Partial<Record<string, string>>;

export interface DeadlockRosterRow {
  hero: string;
  nick: string;
}

// Bans are hero names only (no nicknames). Two per team by default.
export type DeadlockRosterBans = string[];

export interface DeadlockRoster {
  left: DeadlockRosterRow[];
  right: DeadlockRosterRow[];
  bansLeft?: DeadlockRosterBans;
  bansRight?: DeadlockRosterBans;
}

// The HUD Manager delivers each "Deadlock roster" panel section as a flat map
// of inputs (`left_1_hero`, `left_1_nick`, ...). Since the panel is split into
// per-team sections, they arrive under `deadlock_roster_left` /
// `deadlock_roster_right`. SHUD's roster tool instead pushes a nested
// `{ left: [{hero, nick}], right: [...] }` payload under `deadlock_roster`.
export type DeadlockRosterInput =
  | DeadlockRoster
  | Partial<Record<string, string>>
  | null;

export interface DeadlockRosterSections {
  deadlock_roster?: DeadlockRosterInput;
  deadlock_roster_left?: Partial<Record<string, string>> | null;
  deadlock_roster_right?: Partial<Record<string, string>> | null;
}

// Number of roster slots per team (hero + nickname).
export const DEADLOCK_ROSTER_SLOTS = 6;

// Number of hero bans per team.
export const DEADLOCK_BANS_PER_TEAM = 2;

/**
 * Resolves the roster input from the HUD config. The panel now sends a single
 * "PICK & BAN" section as a flat map under `deadlock_roster`; SHUD's roster
 * tool pushes a nested payload under the same key. Legacy per-team sections
 * (`deadlock_roster_left` / `deadlock_roster_right`) are still merged for
 * backward compatibility.
 */
export function mergeDeadlockRosterSections(
  sections: DeadlockRosterSections
): DeadlockRosterInput {
  const flat: Record<string, string> = {};
  let hasFlat = false;
  for (const key of ["deadlock_roster_left", "deadlock_roster_right"] as const) {
    const section = sections[key];
    if (section && typeof section === "object") {
      for (const [k, v] of Object.entries(section)) {
        if (v != null && String(v).trim() !== "") {
          flat[k] = String(v);
          hasFlat = true;
        }
      }
    }
  }
  if (hasFlat) return flat;

  // Single merged panel section / SHUD nested payload.
  return sections.deadlock_roster ?? null;
}

/**
 * Normalizes either representation (nested from SHUD, flat from the panel)
 * into the canonical `DeadlockRoster` shape used by the HUD.
 */
export function normalizeDeadlockRoster(
  input: DeadlockRosterInput | undefined
): DeadlockRoster | undefined {
  if (!input || typeof input !== "object") return undefined;

  // SHUD form: already has `left`/`right` arrays.
  const nested = input as DeadlockRoster;
  if (Array.isArray(nested.left) || Array.isArray(nested.right)) {
    return {
      left: normalizeRosterRows(nested.left),
      right: normalizeRosterRows(nested.right),
      bansLeft: normalizeBans(nested.bansLeft),
      bansRight: normalizeBans(nested.bansRight),
    };
  }

  // Panel form: flat keys `left_1_hero` / `left_1_nick` / `left_ban_1`.
  const flat = input as Partial<Record<string, string>>;
  const build = (side: TeamSide): DeadlockRosterRow[] => {
    const rows: DeadlockRosterRow[] = [];
    for (let i = 1; i <= DEADLOCK_ROSTER_SLOTS; i++) {
      const hero = String(flat[`${side}_${i}_hero`] ?? "").trim();
      const nick = String(flat[`${side}_${i}_nick`] ?? "").trim();
      if (hero || nick) rows.push({ hero, nick });
    }
    return rows;
  };
  const buildBans = (side: TeamSide): DeadlockRosterBans => {
    const bans: DeadlockRosterBans = [];
    for (let i = 1; i <= DEADLOCK_BANS_PER_TEAM; i++) {
      const hero = String(flat[`${side}_ban_${i}`] ?? "").trim();
      if (hero) bans.push(hero);
    }
    return bans;
  };

  return {
    left: build("left"),
    right: build("right"),
    bansLeft: buildBans("left"),
    bansRight: buildBans("right"),
  };
}

function normalizeBans(bans: unknown): DeadlockRosterBans {
  if (!Array.isArray(bans)) return [];
  return bans.map((b) => String(b ?? "").trim()).filter(Boolean);
}

function normalizeRosterRows(rows: unknown): DeadlockRosterRow[] {
  if (!Array.isArray(rows)) return [];
  return rows
    .map((r: any) => ({
      hero: String(r?.hero ?? "").trim(),
      nick: String(r?.nick ?? "").trim(),
    }))
    .filter((r) => r.hero || r.nick);
}

// Matches relay-electron /api/players output (loosely typed; DB can contain extras)
export interface PlayersDbEntry {
  _id: string | null;
  username: string;
  realname: string;
  firstName?: string;
  lastName?: string;
  steamid: string;
  country?: string;
  avatar?: string;
  avatarRelative?: string;
  avatarAbsolute?: string;
  extra?: Record<string, any>;
  legacy?: Record<string, any>;

  // fields added by Deadlock roster tool
  hero?: { name: string };
  team?: { side: TeamSide };
  name?: string;
  _manual?: boolean;
  _verified?: boolean;
}

export interface HudConfig extends DeadlockRosterSections {
  display_settings?: {
    left_username?: string;
    right_username?: string;
    left_name?: string;
    right_name?: string;
  };

  // Deadlock roster. Provided by the per-team panel sections
  // (`deadlock_roster_left` / `deadlock_roster_right`) or, for SHUD's roster
  // tool, as a nested `{ left: [...], right: [...] }` payload under
  // `deadlock_roster` (via relay configOverride).
  allplayers?: Record<string, PlayersDbEntry>;

  // Match bar player nicknames (HUD settings "Match bar players" section)
  match_bar_players?: MatchBarPlayers;
}
