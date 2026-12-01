import React from "react";
import { apiUrl } from "../../api/api";
import { Match, MatchTeam } from "../../api";
import "./matchheader.scss";
import leftDefaultLogo from "../../asset/left_team.png";
import rightDefaultLogo from "../../asset/right_team.png";
import type {
  MatchBarPlayers,
  PlayersDbEntry,
} from "../../api/hudConfig";
import { MATCH_BAR_PLAYERS_PER_TEAM } from "../../api/hudConfig";

type Side = "left" | "right";

const DEFAULT_TEAM_NAMES: Record<Side, string> = {
  left: "Amber Hand",
  right: "Sapphire Flame",
};

const DEFAULT_TEAM_COLORS: Record<Side, string> = {
  left: "#ac8841", // Deadlock amber
  right: "#4359ac", // Deadlock sapphire
};

// Both header rows share the same grid defined in matchheader.scss.

// Width of the center BO block (px). The gap between the left and right
// player groups equals this width plus BO_GAP_PADDING, so the empty space
// is slightly wider than the BO block.
const BO_BLOCK_WIDTH = 126;
const BO_GAP_PADDING = 80;



function getDisplayName(team?: MatchTeam | null): string {
  if (!team) return "";
  return String(team.shortName || team.name || "").trim();
}

function parseBestOf(match: Match): number | null {
  const mt = (match as any)?.matchType;
  if (!mt) return null;
  const s = String(mt).trim().toLowerCase();
  // common forms: "bo3", "BO5", "best of 3"
  const m =
    s.match(/bo\s*(\d+)/) || s.match(/best\s*of\s*(\d+)/) || s.match(/(\d+)/);
  const n = m ? Number(m[1] || m[0]) : NaN;
  return Number.isFinite(n) ? n : null;
}

function getSeriesMapCount(bestOf: number | null): number {
  if (!bestOf || bestOf <= 0) return 0;
  // bo3 => 2 maps, bo5 => 3 maps
  return Math.floor(bestOf / 2) + 1;
}

function getTeamColor(team: MatchTeam | null | undefined, fallback: string): string {
  // Try common fields that might be present in match data
  const c =
    (team as any)?.color ??
    (team as any)?.primaryColor ??
    (team as any)?.teamColor;
  if (typeof c === "string" && c.trim()) return c.trim();
  return fallback;
}

function getSeriesWins(team?: MatchTeam | null): number | null {
  if (!team) return null;
  const raw =
    (team as any)?.wins ?? (team as any)?.matches_won_this_series;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/**
 * Logo box: remote team logo (from the API) with a bundled fallback logo.
 * Renders into the CS2 `.logo` plate via CSS (fixed 105x70 sub-panel).
 */
function TeamLogo({
  team,
  fallbackSrc,
}: {
  team?: MatchTeam | null;
  fallbackSrc: string;
}) {
  const id = team && (team as any).id ? String((team as any).id) : "";
  const name = getDisplayName(team);
  const [logoOk, setLogoOk] = React.useState(true);

  const isRemote = Boolean(id) && logoOk;
  const src = isRemote ? `${apiUrl}api/teams/logo/${encodeURIComponent(id)}` : fallbackSrc;

  return (
    <div className="matchheader__logo">
      <img
        src={src}
        alt={name ? `${name} logo` : "Team logo"}
        onError={() => {
          // Fall back to the bundled logo once, then stop to avoid a loop.
          if (isRemote) setLogoOk(false);
        }}
      />
    </div>
  );
}

/**
 * One side of the header: team-name plate, logo box and a colored round dot.
 * Kept public-API only: all values come from the `match` payload.
 */
function TeamPanel({
  side,
  team,
  fallbackName,
  fallbackLogo,
}: {
  side: Side;
  team?: MatchTeam | null;
  fallbackName: string;
  fallbackLogo: string;
}) {
  const name = getDisplayName(team) || fallbackName;
  return (
    <div className={`matchheader__side matchheader__side--${side}`}>
      <div className="matchheader__bar" />
      <TeamLogo team={team} fallbackSrc={fallbackLogo} />
      <div className="matchheader__teamName" title={name}>
        {name}
      </div>
    </div>
  );
}

/**
 * Player nicknames block shown right under the match bar.
 * Two teams (left/right), each with MATCH_BAR_PLAYERS_PER_TEAM slots.
 * Values come from the HUD settings ("Match bar players" text inputs).
 */
function MatchBarPlayersBlock({ players }: { players?: MatchBarPlayers }) {
  const source: MatchBarPlayers = players ?? {};

  const getNick = (side: Side, index: number): string =>
    String(source?.[`${side}_${index}`] ?? "").trim();

  const renderTeam = (side: Side) => (
    <div className={`matchheader__playersTeam matchheader__playersTeam--${side}`}>
      {new Array(MATCH_BAR_PLAYERS_PER_TEAM).fill(0).map((_, i) => {
        const nick = getNick(side, i + 1);
        return (
          <div
            key={`${side}-${i}`}
            className="matchheader__playerSlot"
            title={nick || undefined}
          >
            {nick ? <PlayerNick nick={nick} /> : null}
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="matchheader__players">
      {renderTeam("left")}
      {renderTeam("right")}
    </div>
  );
}

// Base / minimum font sizes for player nicknames (px).
const NICK_FONT_BASE = 16;
const NICK_FONT_MIN = 8;
// Horizontal padding of a nickname slot (kept in sync with scss: padding 0 6px).
const NICK_PADDING_HINT = 12;

/**
 * Nickname that shrinks its font-size when it does not fit the slot,
 * so long names stay readable without breaking the layout.
 * Measures an unconstrained clone, independently of the visible text box.
 */
function PlayerNick({ nick }: { nick: string }) {
  const [fontSize, setFontSize] = React.useState(NICK_FONT_BASE);
  const elRef = React.useRef<HTMLSpanElement | null>(null);
  const measureRef = React.useRef<HTMLSpanElement | null>(null);

  React.useLayoutEffect(() => {
    const el = elRef.current;
    const measure = measureRef.current;
    if (!el || !measure) return;

    const fit = () => {
      const parent = el.parentElement;
      if (!parent) return;

      // The slot width is stable (flex: 1 1 0 / min-width: 0), so it is a
      // reliable limit to fit the nickname into.
      const available = parent.clientWidth - NICK_PADDING_HINT;
      if (available <= 0) return;

      // Shrink the hidden clone until the raw text width fits the slot.
      let size = NICK_FONT_BASE;
      while (size > NICK_FONT_MIN) {
        measure.style.fontSize = `${size}px`;
        if (measure.scrollWidth <= available) break;
        size -= 1;
      }
      measure.style.fontSize = `${size}px`;
      const measuredWidth = measure.getBoundingClientRect().width;
      const fittedSize = measuredWidth > available
        ? size * available / measuredWidth
        : size;
      setFontSize(fittedSize);
    };

    let active = true;
    const update = () => { if (active) fit(); };
    const observer = new ResizeObserver(update);
    if (el.parentElement) observer.observe(el.parentElement);
    fit();
    void document.fonts.ready.then(update);
    document.fonts.addEventListener("loadingdone", update);
    return () => {
      active = false;
      observer.disconnect();
      document.fonts.removeEventListener("loadingdone", update);
    };
  }, [nick]);

  return (
    <>
      <span
        ref={elRef}
        className="matchheader__playerNick"
        style={{ fontSize: `${fontSize}px` }}
      >
        {nick}
      </span>
      {/* Hidden clone used only to measure the raw text width */}
      <span
        ref={measureRef}
        className="matchheader__playerNickMeasure"
        aria-hidden="true"
      >
        {nick}
      </span>
    </>
  );
}

export function MatchHeader({
  match,
  allPlayers,
  leftColor,
  rightColor,
  players,
}: {
  match: Match;
  allPlayers?: Record<string, PlayersDbEntry>;
  leftColor?: string;
  rightColor?: string;
  players?: MatchBarPlayers;
}) {
  // When there is no active match, still render a header with default teams.
  const noActiveMatch = !match;

  const bo = noActiveMatch ? 1 : parseBestOf(match);
  const showBo = bo !== null;

  const leftWins = noActiveMatch ? 0 : (getSeriesWins(match?.left) ?? 0);
  const rightWins = noActiveMatch ? 0 : (getSeriesWins(match?.right) ?? 0);

  const mapCount = getSeriesMapCount(bo);
  const showSeries = !noActiveMatch && mapCount > 0;

  // Whether any nickname is configured in the HUD settings. When none are,
  // the whole players block is omitted so the team name plates can take the
  // full height of the header.
  const hasPlayers = React.useMemo(
    () => Boolean(players) && Object.values(players as MatchBarPlayers).some(
      (v) => String(v ?? "").trim()
    ),
    [players]
  );

  // Deadlock team colors (from match payload, falling back to Deadlock defaults)
  const resolvedLeftColor = getTeamColor(
    match?.left ?? null,
    leftColor || DEFAULT_TEAM_COLORS.left
  );
  const resolvedRightColor = getTeamColor(
    match?.right ?? null,
    rightColor || DEFAULT_TEAM_COLORS.right
  );

  return (
    <div
      className={"matchheader" + (hasPlayers ? "" : " matchheader--noPlayers")}
      style={{
        ["--left-team-color" as any]: resolvedLeftColor,
        ["--right-team-color" as any]: resolvedRightColor,
        ["--sub-panel-color" as any]: "rgba(0, 0, 0, 0.6)",
        ["--bo-gap" as any]: `${BO_BLOCK_WIDTH + BO_GAP_PADDING}px`,
        // The same central column separates names and player groups.
      }}
    >
      <div className="matchheader__barRow">
        <div className="matchheader__side matchheader__side--left">
          <TeamPanel
            side="left"
            team={match?.left}
            fallbackName={DEFAULT_TEAM_NAMES.left}
            fallbackLogo={leftDefaultLogo}
          />
        </div>

        <div className="matchheader__center">
          {showSeries ? (
            <div className="matchheader__winsBoxContainer matchheader__winsBoxContainer--left">
              {new Array(mapCount).fill(0).map((_, i) => (
                <div
                  key={`l-${i}`}
                  className={
                    "matchheader__winsBox matchheader__winsBox--left" +
                    (leftWins > i ? " matchheader__winsBox--win" : "")
                  }
                />
              ))}
            </div>
          ) : null}

          {showBo ? (
            <div className="matchheader__matchType">{`BO${bo}`}</div>
          ) : null}

          {showSeries ? (
            <div className="matchheader__winsBoxContainer matchheader__winsBoxContainer--right">
              {new Array(mapCount).fill(0).map((_, i) => (
                <div
                  key={`r-${i}`}
                  className={
                    "matchheader__winsBox matchheader__winsBox--right" +
                    (rightWins > i ? " matchheader__winsBox--win" : "")
                  }
                />
              ))}
            </div>
          ) : null}
        </div>

        <div className="matchheader__side matchheader__side--right">
          <TeamPanel
            side="right"
            team={match?.right}
            fallbackName={DEFAULT_TEAM_NAMES.right}
            fallbackLogo={rightDefaultLogo}
          />
        </div>
      </div>

      {/* Hidden entirely when no players are configured, so the team
          name plates use the full header height on their own. */}
      {hasPlayers ? <MatchBarPlayersBlock players={players} /> : null}
    </div>
  );
}
