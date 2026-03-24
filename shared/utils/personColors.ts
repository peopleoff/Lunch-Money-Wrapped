export type ColorSet = {
  bg: string;
  border: string;
  bar: string;
  initial: string;
  cardGradient: string;
};

// Palette for persons — order matches config order
const PERSON_PALETTE: ColorSet[] = [
  {
    bg: "bg-violet-500/10",
    border: "border-l-violet-500",
    bar: "bg-violet-500",
    initial: "bg-violet-500",
    cardGradient: "from-violet-800/50 to-violet-900/50 border-violet-500/30",
  },
  {
    bg: "bg-pink-500/10",
    border: "border-l-pink-500",
    bar: "bg-pink-500",
    initial: "bg-pink-500",
    cardGradient: "from-pink-800/50 to-pink-900/50 border-pink-500/30",
  },
  {
    bg: "bg-cyan-500/10",
    border: "border-l-cyan-500",
    bar: "bg-cyan-500",
    initial: "bg-cyan-500",
    cardGradient: "from-cyan-800/50 to-cyan-900/50 border-cyan-500/30",
  },
  {
    bg: "bg-emerald-500/10",
    border: "border-l-emerald-500",
    bar: "bg-emerald-500",
    initial: "bg-emerald-500",
    cardGradient: "from-emerald-800/50 to-emerald-900/50 border-emerald-500/30",
  },
  {
    bg: "bg-rose-500/10",
    border: "border-l-rose-500",
    bar: "bg-rose-500",
    initial: "bg-rose-500",
    cardGradient: "from-rose-800/50 to-rose-900/50 border-rose-500/30",
  },
  {
    bg: "bg-indigo-500/10",
    border: "border-l-indigo-500",
    bar: "bg-indigo-500",
    initial: "bg-indigo-500",
    cardGradient: "from-indigo-800/50 to-indigo-900/50 border-indigo-500/30",
  },
];

/**
 * Build a name → ColorSet map. Names get palette colors in order.
 */
export function buildPersonColorMap(names: string[]): Record<string, ColorSet> {
  const map: Record<string, ColorSet> = {};
  for (let i = 0; i < names.length; i++) {
    const name = names[i]!;
    map[name] = PERSON_PALETTE[i % PERSON_PALETTE.length]!;
  }
  return map;
}
