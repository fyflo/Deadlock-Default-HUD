import React, { useMemo, useState } from "react";
import type {
  DeadlockRoster,
  DeadlockRosterRow,
  PlayersDbEntry,
  TeamSide,
} from "../../api/hudConfig";
import { DEADLOCK_BANS_PER_TEAM } from "../../api/hudConfig";
import { apiUrl } from "../../api/api";
import leftDefaultLogo from "../../asset/left_team.png";
import rightDefaultLogo from "../../asset/right_team.png";
import "./picks.scss";

// Use relay-electron static file server.
// Files are located at:
// - H:\SHUD3\relay-electron\src\files\Deadlock\heroes\<hero>_card.webp
// - H:\SHUD3\relay-electron\src\files\Deadlock\heroes\icon\<hero>_mm.png
// and served by relay at:
// - http://localhost:<port>/files/Deadlock/heroes/...
// When running the HUD in Vite dev mode (port 3500), the game relay/static file server is usually on `apiUrl` (default :1349).
// In production inside the HUD Manager/Relay, `apiUrl` is often just `/`, so we keep paths relative.
const RELAY_ORIGIN = apiUrl.startsWith("http") ? apiUrl.replace(/\/+$/g, "") : "";

const HERO_CARDS_BASE_URL = `${RELAY_ORIGIN}/files/Deadlock/heroes`;
const HERO_ICONS_BASE_URL = `${RELAY_ORIGIN}/files/Deadlock/heroes/icon`;

function getSeriesWins(team?: any | null): number | null {
  if (!team) return null;
  const raw = (team as any)?.wins ?? (team as any)?.matches_won_this_series;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function DraftTeamLogo({
  team,
  fallbackSrc,
}: {
  team?: any | null;
  fallbackSrc: string;
}) {
  const id = team && (team as any).id ? String((team as any).id) : "";
  const name = String(team?.shortName || team?.name || "").trim();
  const [imgOk, setImgOk] = React.useState(true);

  // MatchHeader uses `${apiUrl}api/...` too.
  const apiBase = apiUrl.startsWith("http") ? apiUrl : "/";
  const imgSrc = id ? `${apiBase}api/teams/logo/${encodeURIComponent(id)}` : "";

  // 1) missing/broken remote => fallback
  // 2) broken fallback => hide
  if (!id || !imgOk) {
    return (
      <img
        className="deadlock-draft__teamLogo"
        src={fallbackSrc}
        alt={name ? `${name} logo` : "Team logo"}
        onError={() => setImgOk(false)}
      />
    );
  }

  return (
    <img
      className="deadlock-draft__teamLogo"
      src={imgSrc}
      alt={name ? `${name} logo` : "Team logo"}
      onError={() => setImgOk(false)}
    />
  );
}

/**
 * Team logo for the draft side box. When the team has a real logo (remote id)
 * we show only that logo; the bundled placeholder is rendered (behind, as a
 * CSS background) only when no real logo is available, so real team logos are
 * never mixed with the generic placeholder.
 */
function DraftSideLogo({
  team,
  fallbackSrc,
  side,
}: {
  team?: any | null;
  fallbackSrc: string;
  side: TeamSide;
}) {
  const hasRealLogo = Boolean(team && (team as any).id);

  if (!hasRealLogo) {
    return (
      <div
        className={`deadlock-draft__sidePickPlaceholder deadlock-draft__sidePickPlaceholder--${side}`}
      />
    );
  }

  return <DraftTeamLogo team={team} fallbackSrc={fallbackSrc} />;
}

function slugifyHeroName(hero: string): string {
  return normalizeHeroName(hero)
    .toLowerCase()
    .replace(/[']/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

// Some hero card/icon files in the SHUD asset pack use a capitalized name
// (`Dynamo_card.webp`, `Paradox_card.webp`) instead of a lowercase slug.
// Map a hero's lowercase slug to the exact filename stem used on disk.
const HERO_FILE_STEM_OVERRIDES: Record<string, string> = {
  dynamo: "Dynamo",
  paradox: "Paradox",
};

// Build the list of filename stems to try for a hero (most specific first).
function getHeroFileStems(hero: string): string[] {
  const slug = slugifyHeroName(hero);
  if (!slug) return [];
  const compact = slug.replace(/_/g, "");

  const stems = new Set<string>();
  const override = HERO_FILE_STEM_OVERRIDES[compact];
  if (override) stems.add(override);
  stems.add(compact); // e.g. "vampirebat"
  stems.add(slug);    // e.g. "grey_talon"
  return Array.from(stems);
}

function getHeroCardSrcCandidates(hero: string): string[] {
  return getHeroFileStems(hero).map(
    (stem) => `${HERO_CARDS_BASE_URL}/${stem}_card.webp`
  );
}

function getHeroIconSrcCandidates(hero: string): string[] {
  return getHeroFileStems(hero).map(
    (stem) => `${HERO_ICONS_BASE_URL}/${stem}_mm.png`
  );
}

function normalizeHeroName(hero: string): string {
  return String(hero || "")
    .replace(/\s+/g, " ")
    .trim();
}

function getSidePlayers(
  allPlayers: Record<string, PlayersDbEntry> | undefined,
  side: TeamSide
) {
  const aps = allPlayers && typeof allPlayers === "object" ? allPlayers : {};
  return Object.values(aps)
    .filter((p) => (p as any)?.team?.side === side)
    .map((p) => ({
      nick: String(p?.username || p?.name || "").trim(),
      hero: normalizeHeroName((p as any)?.hero?.name || (p as any)?.extra?.heroName || ""),
      verified: !!(p as any)?._verified,
      avatar: String(
        p?.avatarAbsolute ||
          p?.avatarRelative ||
          p?.avatar ||
          (p as any)?.extra?.avatar ||
          ""
      ).trim(),
    }))
    .filter((p) => p.nick || p.hero);
}

function getSideRoster(roster: DeadlockRoster | undefined, side: TeamSide) {
  const list = roster && typeof roster === "object" ? (roster as any)[side] : [];
  return (Array.isArray(list) ? list : [])
    .map((r: any) => ({
      nick: String(r?.nick || "").trim(),
      hero: normalizeHeroName(r?.hero || ""),
    }))
    .filter((r) => r.nick || r.hero);
}

function getTeamNameFromMatch(match: any, side: TeamSide): string {
  if (!match) return side === "left" ? "Amber Hand" : "Sapphire Flame";
  // MatchHeader uses match.left/match.right naming; align with that.
  const team = side === "left" ? match?.left : match?.right;
  const name = String(team?.shortName || team?.name || "").trim();
  if (name) return name;
  return side === "left" ? "LEFT" : "RIGHT";
}

function getTeamColorFromMatch(match: any, side: TeamSide, fallback: string): string {
  const team = side === "left" ? match?.left : match?.right;
  const c = (team as any)?.color ?? (team as any)?.primaryColor ?? (team as any)?.teamColor;
  if (typeof c === "string" && c.trim()) return c.trim();
  return fallback;
}

function englishOnlyHeroName(hero: string): string {
  // Some feeds may contain something like: "BEBOP (БИБОП)".
  // We only want the english part before the first parenthesis.
  const s = normalizeHeroName(hero);
  return s.split("(")[0].trim();
}

function fillToSlots<T>(rows: T[], slots: number): (T | null)[] {
  const out: (T | null)[] = rows.slice(0, slots).map((r) => r);
  while (out.length < slots) out.push(null);
  return out;
}

type PickRowData = {
  nick: string;
  hero: string;
  verified?: boolean;
  avatar?: string;
};

function toSlots(
  preferred: PickRowData[],
  fallback: DeadlockRosterRow[] | PickRowData[],
  slots = 6
): (PickRowData | null)[] {
  const base = preferred.length
    ? preferred
    : (fallback as any[]).map((r: any) => ({
        nick: String(r?.nick || "").trim(),
        hero: normalizeHeroName(r?.hero || ""),
        avatar: String(r?.avatar || "").trim(),
      }));
  return fillToSlots(base, slots);
}

const HeroSlot = ({
  row,
  side,
}: {
  row: PickRowData | null;
  side: TeamSide;
}) => {
  const hero = row?.hero || "";
  const heroEn = englishOnlyHeroName(hero);
  const nick = row?.nick || "";
  const cardCandidates = useMemo(
    () => (heroEn ? getHeroCardSrcCandidates(heroEn) : []),
    [heroEn]
  );
  const [cardIndex, setCardIndex] = useState(0);
  // `null` means every candidate has failed -> render the styled fallback.
  const [cardFailed, setCardFailed] = useState(false);
  const cardSrc = cardFailed ? null : cardCandidates[cardIndex] || null;
  const empty = !hero && !nick;

  return (
    <div
      className={`deadlock-draft__slot deadlock-draft__slot--${side} ${empty ? "is-empty" : ""}`}
    >
      <div className="deadlock-draft__card">
        {cardSrc ? (
          <img
            className="deadlock-draft__cardImg"
            src={cardSrc}
            alt={hero}
            onError={() => {
              // Try the next candidate; drop to the styled fallback once spent.
              setCardIndex((i) => {
                if (i + 1 < cardCandidates.length) return i + 1;
                setCardFailed(true);
                return i;
              });
            }}
          />
        ) : (
          <div className="deadlock-draft__cardFallback" />
        )}
      </div>
      <div className="deadlock-draft__status" title={hero || nick}>
        {heroEn || nick ? heroEn || nick : ""}
      </div>
    </div>
  );
};

// Compact hero card used for bans (no nickname, dimmed style).
const BanSlot = ({ hero, side }: { hero: string | null; side: TeamSide }) => {
  const heroEn = hero ? englishOnlyHeroName(hero) : "";
  const cardCandidates = useMemo(
    () => (heroEn ? getHeroCardSrcCandidates(heroEn) : []),
    [heroEn]
  );
  const [cardIndex, setCardIndex] = useState(0);
  const [cardFailed, setCardFailed] = useState(false);
  const cardSrc = cardFailed ? null : cardCandidates[cardIndex] || null;

  return (
    <div
      className={`deadlock-draft__ban deadlock-draft__ban--${side} ${
        heroEn ? "" : "is-empty"
      }`}
      title={heroEn}
    >
      <div className="deadlock-draft__card">
        {cardSrc ? (
          <img
            className="deadlock-draft__cardImg"
            src={cardSrc}
            alt={heroEn}
            onError={() => {
              setCardIndex((i) => {
                if (i + 1 < cardCandidates.length) return i + 1;
                setCardFailed(true);
                return i;
              });
            }}
          />
        ) : (
          <div className="deadlock-draft__cardFallback" />
        )}
      </div>
    </div>
  );
};

export const Picks = ({
  show,
  roster,
  allPlayers,
  match,
}: {
  show: boolean;
  roster?: DeadlockRoster;
  allPlayers?: Record<string, PlayersDbEntry>;
  match?: any;
}) => {
  if (!show) return null;

  const noActiveMatch = !match;

  // Prefer verified allPlayers mapping (LoL-like) because it contains enriched player objects.
  const left = getSidePlayers(allPlayers, "left");
  const right = getSidePlayers(allPlayers, "right");
  const fallbackLeft = getSideRoster(roster, "left");
  const fallbackRight = getSideRoster(roster, "right");

  // Dota2-like layout expects fixed number of visible slots.
  const leftSlots = toSlots(left, fallbackLeft, 6);
  const rightSlots = toSlots(right, fallbackRight, 6);

  // Two bans per team (hero names only).
  const leftBans = fillToSlots(roster?.bansLeft ?? [], DEADLOCK_BANS_PER_TEAM);
  const rightBans = fillToSlots(roster?.bansRight ?? [], DEADLOCK_BANS_PER_TEAM);

  const leftTeamName = getTeamNameFromMatch(match, "left");
  const rightTeamName = getTeamNameFromMatch(match, "right");

  const leftTeamColor = getTeamColorFromMatch(match, "left", "#ac8841");
  const rightTeamColor = getTeamColorFromMatch(match, "right", "#4359ac");

  const leftSeriesWins = noActiveMatch ? 0 : (getSeriesWins(match?.left) ?? 0);
  const rightSeriesWins = noActiveMatch ? 0 : (getSeriesWins(match?.right) ?? 0);

  return (
    <div
      className="deadlock-draft"
      style={{
        ["--draft-left-color" as any]: leftTeamColor,
        ["--draft-right-color" as any]: rightTeamColor,
      }}
    >
      <div className="deadlock-draft__teamNames">
        <div
          className="deadlock-draft__teamNameTop deadlock-draft__teamNameTop--left"
          title={noActiveMatch ? "LEFT" : leftTeamName}
        >
          {leftTeamName}
        </div>

        <div className="deadlock-draft__bans">
          <div className="deadlock-draft__bansGroup deadlock-draft__bansGroup--left">
            {leftBans.map((hero, i) => (
              <BanSlot key={`lb-${i}`} hero={hero} side="left" />
            ))}
          </div>
          <div className="deadlock-draft__bansGroup deadlock-draft__bansGroup--right">
            {rightBans.map((hero, i) => (
              <BanSlot key={`rb-${i}`} hero={hero} side="right" />
            ))}
          </div>
        </div>

        <div
          className="deadlock-draft__teamNameTop deadlock-draft__teamNameTop--right"
          title={noActiveMatch ? "RIGHT" : rightTeamName}
        >
          {rightTeamName}
        </div>
      </div>

      <div className="deadlock-draft__container">
        <div className="deadlock-draft__team deadlock-draft__team--left">
          <div className="deadlock-draft__slots deadlock-draft__slots--left">
            {leftSlots.map((r, i) => (
              <HeroSlot key={`l-${i}`} row={r} side="left" />
            ))}
          </div>
        </div>

        <div className="deadlock-draft__center">
          <div className="deadlock-draft__picksIndicator">
            <div className="deadlock-draft__sidePick deadlock-draft__sidePick--left">
              <DraftSideLogo
                team={match?.left}
                fallbackSrc={leftDefaultLogo}
                side="left"
              />
            </div>
            <div className="deadlock-draft__sidePick deadlock-draft__sidePick--right">
              <DraftSideLogo
                team={match?.right}
                fallbackSrc={rightDefaultLogo}
                side="right"
              />
            </div>
          </div>

          {!noActiveMatch ? (
            <div className="deadlock-draft__seriesScore" title="Series score">
              <span className="deadlock-draft__seriesScoreLeft">
                {leftSeriesWins}
              </span>
              <span className="deadlock-draft__seriesScoreSep">:</span>
              <span className="deadlock-draft__seriesScoreRight">
                {rightSeriesWins}
              </span>
            </div>
          ) : null}
        </div>

        <div className="deadlock-draft__team deadlock-draft__team--right">
          <div className="deadlock-draft__slots deadlock-draft__slots--right">
            {rightSlots.map((r, i) => (
              <HeroSlot key={`r-${i}`} row={r} side="right" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
