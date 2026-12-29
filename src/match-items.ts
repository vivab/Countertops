import { UTILITY_DEFS } from "./utility-catalog";

/** In-round virtual purchases. These dollars are separate from account S/G. */
export type MatchItem = {
  id: string;
  name: string;
  price: number;
  team: "both" | "ct" | "t";
  category: "equipment" | "grenades";
};
export const MATCH_ITEMS: readonly MatchItem[] = [
  {
    id: "helmet",
    name: "Шлем",
    price: 400,
    team: "both",
    category: "equipment",
  },
  {
    id: "vest",
    name: "Бронежилет",
    price: 600,
    team: "both",
    category: "equipment",
  },
  {
    id: "kit",
    name: "Набор сапёра",
    price: 400,
    team: "ct",
    category: "equipment",
  },
  {
    id: "ammo",
    name: "Боезапас",
    price: 200,
    team: "both",
    category: "equipment",
  },
  ...UTILITY_DEFS.map(({ id, name, price, team }) => ({
    id,
    name,
    price,
    team,
    category: "grenades" as const,
  })),
];
export const matchItemById = (id: string) =>
  MATCH_ITEMS.find((item) => item.id === id);
