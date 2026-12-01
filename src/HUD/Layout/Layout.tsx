import React, { useEffect, useState } from "react";
import { configs } from "../../App";
import { CameraTemplate } from './../CameraTemplate';
import { Match } from "../../api";
import { MatchHeader } from "../MatchHeader/MatchHeader";
import type {
  DeadlockRoster,
  HudConfig,
  MatchBarPlayers,
  PlayersDbEntry,
} from "../../api/hudConfig";
import { normalizeDeadlockRoster, mergeDeadlockRosterSections } from "../../api/hudConfig";
import { Picks } from "../Picks/Picks";
import { PlayerAvatarsOverlay } from "../PlayerAvatarsOverlay";

function getTeamColor(team: any, fallback: string): string {
  const c = team?.color ?? team?.primaryColor ?? team?.teamColor;
  if (typeof c === "string" && c.trim()) return c.trim();
  return fallback;
}

type ViewType = "game" | "draft" | null;

export const Layout = ({
  view,
  match,
  showAvatars,
}: {
  view: ViewType;
  match: Match;
  showAvatars: boolean;
}) => {
  const [ hostsInfo, setHostsInfo ] = useState({ left: { username: '@GuyOne', name: 'Guy One'}, right: { username: '@GuyTwo', name: 'Guy Two'}})
  const [ allPlayers, setAllPlayers ] = useState<Record<string, PlayersDbEntry>>({});
  const [ deadlockRoster, setDeadlockRoster ] = useState<DeadlockRoster | null>(null);
  const [ matchBarPlayers, setMatchBarPlayers ] = useState<MatchBarPlayers>({});

  const showGame = view === "game";
  const showDraft = view === "draft";
  const hudVisible = Boolean(view);

  // Default Deadlock team colors (fallback when match payload does not provide colors)
  const leftTeamColor = getTeamColor((match as any)?.left, "#ac8841");
  const rightTeamColor = getTeamColor((match as any)?.right, "#4359ac");

  useEffect(() => {
    const applyConfig = (data: any) => {
      const cfg = (data || {}) as HudConfig;

      // Existing host display settings
      if(cfg.display_settings) {
        const { left_username, right_username, left_name, right_name } = cfg.display_settings;
        setHostsInfo({
          left: {
            username: left_username || '',
            name: left_name || ''
          },
          right: {
            username: right_username || '',
            name: right_name || ''
          }
        });
      }

      // Deadlock roster tool payload
      if(cfg.allplayers && typeof cfg.allplayers === 'object') {
        setAllPlayers(cfg.allplayers);
      }

      if((cfg as any).deadlock_roster || (cfg as any).deadlock_roster_left || (cfg as any).deadlock_roster_right) {
        setDeadlockRoster(
          normalizeDeadlockRoster(mergeDeadlockRosterSections(cfg as any)) ?? null
        );
      }

      // Match bar player nicknames (HUD settings "Match bar players" section).
      // The HUD Manager nests a section's inputs under its `name`, but be
      // tolerant of a flat payload (`left_1`, `right_1`, ...) as a fallback.
      const grouped = cfg.match_bar_players;
      if(grouped && typeof grouped === 'object') {
        setMatchBarPlayers(grouped);
      } else {
        const flat: Record<string, string> = {};
        (Object.keys(cfg) as string[]).forEach((key) => {
          if(/^(left|right)_[1-6]$/.test(key)) {
            flat[key] = String((cfg as any)[key] ?? '');
          }
        });
        setMatchBarPlayers(flat);
      }
    };

    configs.onChange(applyConfig);
    // Apply the config that may have already arrived before this component
    // mounted (socket `hud_config` can fire before React subscribes).
    applyConfig(configs.get());
  }, []);

  // Important: `.layout.hide` applies `opacity: 0` to the whole HUD.
  // We only want to fade the whole HUD when view is null.
  // When view is `draft`, we still want the layout visible.
  return (
    <div className={`layout ${view ? 'show' : 'hide'}`}>
      <PlayerAvatarsOverlay
        // Stop rotating avatars when HUD is hidden (no view)
        show={hudVisible && showAvatars}
        allPlayers={allPlayers}
        leftTeamColor={leftTeamColor}
        rightTeamColor={rightTeamColor}
      />
      {/*
        We keep both layers mounted and fade them independently.
        This preserves smooth transitions when switching game <-> draft,
        without fading out the whole HUD.
      */}
      <div className={`layout-layer ${showGame ? 'show' : 'hide'}`}>
        <MatchHeader
          match={match}
          allPlayers={allPlayers}
          leftColor={leftTeamColor}
          rightColor={rightTeamColor}
          players={matchBarPlayers}
        />
        <div className="cameras">
          <CameraTemplate username={hostsInfo.left.username} name={hostsInfo.left.name} />
          <CameraTemplate username={hostsInfo.right.username} name={hostsInfo.right.name} />
        </div>
      </div>

      <div className={`layout-layer ${showDraft ? 'show' : 'hide'}`}>
        <Picks
          show={true}
          roster={deadlockRoster || undefined}
          allPlayers={allPlayers}
          match={match}
        />
      </div>
    </div>
  )
}