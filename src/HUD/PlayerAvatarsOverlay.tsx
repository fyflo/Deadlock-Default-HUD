import React, { useEffect, useMemo, useRef, useState } from "react";
import type { PlayersDbEntry, TeamSide } from "../api/hudConfig";
import { apiUrl } from "../api/api";
import "./playerAvatarsOverlay.scss";

type PlayerRow = {
  id: string;
  side: TeamSide;
  nick: string;
  hero?: string;
  avatar?: string;
  playerName?: string;
  hasPlayerAvatar: boolean;
};

function englishOnlyLabel(s: string): string {
  // If a string contains localized name in parentheses, keep only the first part.
  // Example: "Mirage (Мираж)" -> "Mirage"
  return String(s || "").split("(")[0].trim();
}

function toRgbTriplet(color: string | undefined | null, fallback: string): string {
  const c = String(color || "").trim();
  if (!c) return fallback;

  // #rgb or #rrggbb
  if (c.startsWith("#")) {
    const hex = c.slice(1);
    const norm =
      hex.length === 3
        ? hex
            .split("")
            .map((ch) => ch + ch)
            .join("")
        : hex;
    if (norm.length === 6 && /^[0-9a-fA-F]{6}$/.test(norm)) {
      const r = parseInt(norm.slice(0, 2), 16);
      const g = parseInt(norm.slice(2, 4), 16);
      const b = parseInt(norm.slice(4, 6), 16);
      return `${r}, ${g}, ${b}`;
    }
    return fallback;
  }

  // rgb(...) / rgba(...)
  const m = c.match(
    /rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i
  );
  if (m) {
    const r = Math.min(255, Math.max(0, Number(m[1])));
    const g = Math.min(255, Math.max(0, Number(m[2])));
    const b = Math.min(255, Math.max(0, Number(m[3])));
    return `${r}, ${g}, ${b}`;
  }

  return fallback;
}

// Use relay-electron static file server.
// Files are located at:
// - H:\SHUD3\relay-electron\src\files\Deadlock\heroes\<hero>_card.webp
// - H:\SHUD3\relay-electron\src\files\Deadlock\heroes\icon\<hero>_mm.png
// and served by relay at:
// - http://localhost:<port>/files/Deadlock/heroes/...
const RELAY_ORIGIN = apiUrl.startsWith("http") ? apiUrl.replace(/\/+$/g, "") : "";
const HERO_CARDS_BASE_URL = `${RELAY_ORIGIN}/files/Deadlock/heroes`;
const HERO_ICONS_BASE_URL = `${RELAY_ORIGIN}/files/Deadlock/heroes/icon`;
const PLAYER_SILHOUETTE_URL = `${RELAY_ORIGIN}/files/img/player_silhouette.png`;
const PREVIEW_CACHE_PREFIX = "deadlock-player-preview:";

function getCachedPreview(key?: string | null): string | null {
  if (!key) return null;
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    const cached = window.localStorage.getItem(`${PREVIEW_CACHE_PREFIX}${key}`);
    return cached || null;
  } catch (err) {
    console.warn("player-preview cache read failed", err);
    return null;
  }
}

function setCachedPreview(key: string | null | undefined, value: string | null) {
  if (!key) return;
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    const storageKey = `${PREVIEW_CACHE_PREFIX}${key}`;
    if (value) {
      window.localStorage.setItem(storageKey, value);
    } else {
      window.localStorage.removeItem(storageKey);
    }
  } catch (err) {
    console.warn("player-preview cache write failed", err);
  }
}

function normalizeHeroName(hero: string): string {
  return String(hero || "")
    .replace(/\s+/g, " ")
    .trim();
}

function slugifyHeroName(hero: string): string {
  return normalizeHeroName(hero)
    .toLowerCase()
    .replace(/['\u001f\u007f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function getHeroCardSrcCandidates(hero: string): string[] {
  return getHeroFileStems(hero).map(
    (stem) => `${HERO_CARDS_BASE_URL}/${stem}_card.webp`
  );
}

function getHeroIconSrc(hero: string): string | null {
  const stems = getHeroFileStems(hero);
  return stems.length ? `${HERO_ICONS_BASE_URL}/${stems[0]}_mm.png` : null;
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

function canLoadImage(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = "async";
    img.loading = "eager";
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
    img.src = url;
  });
}

function buildHeroImageCandidates(
  hero: string | undefined,
  playerAvatar: string | undefined,
  preferPlayerAvatar: boolean
): string[] {
  const heroKey = englishOnlyLabel(normalizeHeroName(hero || ""));
  const heroUrls: string[] = [];
  if (heroKey) {
    heroUrls.push(...getHeroCardSrcCandidates(heroKey));
    const icon = getHeroIconSrc(heroKey);
    if (icon) heroUrls.push(icon);
  }

  const urls: string[] = [];

  if (preferPlayerAvatar && playerAvatar) {
    urls.push(playerAvatar);
  }

  urls.push(...heroUrls);

  if (!preferPlayerAvatar && playerAvatar) {
    urls.push(playerAvatar);
  }

  urls.push(PLAYER_SILHOUETTE_URL);
  return urls;
}

function useResolvedPreviewImage(
  hero: string | undefined,
  fallbackAvatar: string | undefined,
  enabled: boolean,
  preferPlayerAvatar: boolean,
  cacheKey: string | null
): string | null {
  const [url, setUrl] = useState<string | null>(() => getCachedPreview(cacheKey));

  useEffect(() => {
    if (!enabled) {
      // Keep last resolved url (so toggling on/off feels instant) but don't start any new loads.
      return;
    }

    let cancelled = false;

    const storageKey = cacheKey;
    const cached = getCachedPreview(storageKey);
    if (cached) {
      setUrl((prev) => prev || cached);
    }

    (async () => {
      const candidates = buildHeroImageCandidates(
        hero,
        fallbackAvatar,
        preferPlayerAvatar
      );
      for (const candidate of candidates) {
        // Try to verify the image is loadable. This removes the "first toggle" lag
        // and allows fallbacks when a specific hero slug doesn't exist.
        const ok = await canLoadImage(candidate);
        if (cancelled) return;
        if (ok) {
          setCachedPreview(storageKey, candidate);
          setUrl(candidate);
          return;
        }
      }
      setCachedPreview(storageKey, null);
      setUrl(null);
    })();

    return () => {
      cancelled = true;
    };
  }, [enabled, hero, fallbackAvatar, preferPlayerAvatar, cacheKey]);

  return url;
}

function pickNick(p: PlayersDbEntry): string {
  const username = String((p as any)?.username || "").trim();
  const name = String((p as any)?.name || "").trim();
  const realname = String((p as any)?.realname || "").trim();
  const firstLast = `${String((p as any)?.firstName || "").trim()} ${String(
    (p as any)?.lastName || ""
  ).trim()}`.trim();
  return username || name || realname || firstLast;
}

function asRow(p: PlayersDbEntry): PlayerRow | null {
  const side = (p as any)?.team?.side as TeamSide | undefined;
  if (side !== "left" && side !== "right") return null;

  const nick = pickNick(p);
  const id = String((p as any)?._id || (p as any)?.steamid || nick || Math.random());
  if (!nick) return null;

  const rawAvatar = String(
    (p as any)?.avatarAbsolute ||
      (p as any)?.avatarRelative ||
      (p as any)?.avatar ||
      (p as any)?.extra?.avatar ||
      ""
  ).trim();

  const resolvedAvatar = (() => {
    if (!rawAvatar) return "";
    if (/^https?:\/\//i.test(rawAvatar)) return rawAvatar;

    // In dev, apiUrl is usually http://localhost:<port>/.
    // In production, apiUrl may be just '/', so keep relative.
    const base = apiUrl && apiUrl.startsWith("http") ? apiUrl.replace(/\/+$/g, "") : "";
    if (!base) return rawAvatar;

    // Ensure we don't end up with double slashes.
    if (rawAvatar.startsWith("/")) return `${base}${rawAvatar}`;
    return `${base}/${rawAvatar}`;
  })();

  // Prefer hero name (if provided by roster tool) over player nick.
  const rawHeroName =
    (p as any)?.hero?.name ||
    (p as any)?.heroName ||
    (p as any)?.extra?.hero?.name ||
    (p as any)?.extra?.heroName ||
    (p as any)?.extra?.hero ||
    "";
  const heroName = englishOnlyLabel(String(rawHeroName || "").trim());
  const playerName = englishOnlyLabel(nick);
  const hasPlayerAvatar = Boolean(resolvedAvatar);
  const label = hasPlayerAvatar
    ? playerName || heroName || ""
    : heroName || playerName || "";

  return {
    id,
    side,
    nick: label,
    hero: heroName,
    avatar: resolvedAvatar || "",
    playerName,
    hasPlayerAvatar,
  };
}

export const PlayerAvatarsOverlay = ({
  show,
  allPlayers,
  leftTeamColor,
  rightTeamColor,
}: {
  show: boolean;
  allPlayers: Record<string, PlayersDbEntry> | undefined;
  leftTeamColor?: string;
  rightTeamColor?: string;
}) => {
  const rows = useMemo(() => {
    const aps = allPlayers && typeof allPlayers === "object" ? allPlayers : {};
    const mapped = (Object.values(aps) as PlayersDbEntry[])
      .map((p) => asRow(p))
      .filter(Boolean) as PlayerRow[];

    const left = mapped.filter((r) => r.side === "left");
    const right = mapped.filter((r) => r.side === "right");

    return { left, right };
  }, [allPlayers]);

  // Preload avatar images once players list is available.
  // This reduces the "first toggle" stutter caused by image decoding/network.
  useEffect(() => {
    const urls = [...rows.left, ...rows.right]
      .map((r) => r.avatar)
      .filter((u): u is string => Boolean(u));

    for (const url of urls) {
      const img = new Image();
      img.decoding = "async";
      img.loading = "eager";
      img.src = url;
    }
  }, [rows.left, rows.right]);

  // Rotating random pick every 10 seconds.
  const [leftIndex, setLeftIndex] = useState(0);
  const [rightIndex, setRightIndex] = useState(0);
  const timerRef = useRef<number | null>(null);

  const pickRandomIndex = (len: number, prev: number) => {
    if (len <= 1) return 0;
    let next = Math.floor(Math.random() * len);
    if (next === prev) next = (next + 1) % len;
    return next;
  };

  // Reset indices when player lists change
  useEffect(() => {
    setLeftIndex((prev) => Math.min(prev, Math.max(0, rows.left.length - 1)));
  }, [rows.left.length]);

  useEffect(() => {
    setRightIndex((prev) => Math.min(prev, Math.max(0, rows.right.length - 1)));
  }, [rows.right.length]);

  useEffect(() => {
    if (!show) {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    // Immediately pick a random on enable
    setLeftIndex((prev) => pickRandomIndex(rows.left.length, prev));
    setRightIndex((prev) => pickRandomIndex(rows.right.length, prev));

    timerRef.current = window.setInterval(() => {
      setLeftIndex((prev) => pickRandomIndex(rows.left.length, prev));
      setRightIndex((prev) => pickRandomIndex(rows.right.length, prev));
    }, 10_000);

    return () => {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [show, rows.left.length, rows.right.length]);

  const leftPick = rows.left[leftIndex] || null;
  const rightPick = rows.right[rightIndex] || null;

  const leftLabel = leftPick?.hasPlayerAvatar
    ? leftPick?.playerName || leftPick?.nick || ""
    : leftPick?.hero || leftPick?.playerName || leftPick?.nick || "";
  const rightLabel = rightPick?.hasPlayerAvatar
    ? rightPick?.playerName || rightPick?.nick || ""
    : rightPick?.hero || rightPick?.playerName || rightPick?.nick || "";

  const leftImg = useResolvedPreviewImage(
    leftPick?.hero,
    leftPick?.avatar,
    !!show && !!leftPick,
    Boolean(leftPick?.hasPlayerAvatar),
    leftPick ? `${leftPick.side}:${leftPick.id}` : null
  );
  const rightImg = useResolvedPreviewImage(
    rightPick?.hero,
    rightPick?.avatar,
    !!show && !!rightPick,
    Boolean(rightPick?.hasPlayerAvatar),
    rightPick ? `${rightPick.side}:${rightPick.id}` : null
  );

  // Do not mount anything until hotkey toggles it on.
  // This prevents the initial "slide in/out" animation on HUD load.
  if (!show) return null;

  // Default Deadlock team colors (fallback when match payload does not provide colors)
  // #ac8841 => 172, 136, 65
  // #4359ac => 67, 89, 172
  const leftRgb = toRgbTriplet(leftTeamColor, "172, 136, 65");
  const rightRgb = toRgbTriplet(rightTeamColor, "67, 89, 172");

  return (
    <div
      className="player-avatars-overlay show"
      style={{
        ["--player-left-color-rgb" as any]: leftRgb,
        ["--player-right-color-rgb" as any]: rightRgb,
      }}
    >
      <div className={`player-preview-box${!leftPick ? " hidden" : ""}`}>
        <div className="player-preview-inner-box">
          <div
            className="player-preview"
            style={{
              backgroundImage: leftImg
                ? `url(${leftImg}),linear-gradient(0deg, rgb(14, 11, 19) 0%, rgb(32, 25, 43) 100%)`
                : `url(${PLAYER_SILHOUETTE_URL}),linear-gradient(0deg, rgb(14, 11, 19) 0%, rgb(120, 120, 120) 100%)`,
            }}
          >
            {/* Keep the same container id as LoL HUD (useful for optional camera overlays) */}
            <div id="cameras-container" />
          </div>
          <div className="bottom-deco" />
          <div className="name">{leftLabel}</div>
        </div>
      </div>

      <div
        className={`player-preview-box right${!rightPick ? " hidden" : ""}`}
      >
        <div className="player-preview-inner-box">
          <div
            className="player-preview"
            style={{
              backgroundImage: rightImg
                ? `url(${rightImg}),linear-gradient(0deg, rgb(14, 11, 19) 0%, rgb(32, 25, 43) 100%)`
                : `url(${PLAYER_SILHOUETTE_URL}),linear-gradient(0deg, rgb(14, 11, 19) 0%, rgb(120, 120, 120) 100%)`,
            }}
          >
            <div id="cameras-container" />
          </div>
          <div className="bottom-deco" />
          <div className="name">{rightLabel}</div>
        </div>
      </div>
    </div>
  );
};
