// Full Deadlock hero roster (English names) used to build the "Deadlock roster"
// panel dropdowns. Keep in sync with the asset pack in
// <SHUD>/src/files/Deadlock/heroes (`<hero>_card.webp`).
// Source of truth: https://deadlock.one/personazhi
export const DEADLOCK_HEROES: string[] = [
  "Abrams",
  "Apollo",
  "Baba",
  "Bebop",
  "Billy",
  "Calico",
  "Celeste",
  "Deadman Danny",
  "Drifter",
  "Dynamo",
  "Graves",
  "Grey Talon",
  "Haze",
  "Holliday",
  "Infernus",
  "Ivy",
  "Kelvin",
  "Lady Geist",
  "Lash",
  "McGinnis",
  "Mina",
  "Mirage",
  "Mo & Krill",
  "Paige",
  "Paradox",
  "Pocket",
  "Rat King",
  "Rem",
  "Seven",
  "Shiv",
  "Silver",
  "Sinclair",
  "Solomon",
  "The Doorman",
  "Venator",
  "Victor",
  "Vindicta",
  "Viscous",
  "Vyper",
  "Warden",
  "Wraith",
  "Yamato",
];

// `<option>` list for a panel.json `select` input (hero name === value === label).
export const DEADLOCK_HERO_SELECT_VALUES = DEADLOCK_HEROES.map((name) => ({
  name,
  label: name,
}));
