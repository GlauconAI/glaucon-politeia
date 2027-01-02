import { z } from "zod";
const safe = (n: number) =>
  z
    .string()
    .max(n)
    .regex(/^[^<>&"'`\\]*$/u)
    .refine(
      (s) =>
        !/(?:file:|obsidian:|\/Users\/|\/Volumes\/|\/NAS\/|https?:|PRIVATE KEY)/i.test(
          s,
        ),
    );
const point = z.string().regex(/^[A-HJ-T](?:[1-9]|1[0-9])$/);
const key = z.string().regex(/^[a-z][a-z0-9-]{1,62}$/);
const lesson = z.strictObject({
  id: key,
  category: safe(24).refine(
    (t) => !!t.trim() && !["全部", "最近", "收藏"].includes(t),
  ),
  title: safe(100).refine((t) => !!t.trim()),
  tags: safe(1500),
  topic: safe(100),
  kind: z.enum(["joseki", "opening", "quiz", "study"]),
  black: z.array(point).max(361),
  white: z.array(point).max(361),
  first: z.union([z.literal(0), z.literal(1)]),
  moves: z.array(z.union([point, z.literal("elsewhere")])).max(200),
  focus: z.int().nonnegative(),
  question: safe(500),
  why: safe(5000),
  whole: z.boolean(),
  steps: z.array(safe(800)).max(201),
  label: safe(100),
  video: z
    .strictObject({
      bv: z.string().regex(/^BV[a-zA-Z0-9]{10}$/),
      part: z.int().positive().max(9999),
      seconds: z.int().nonnegative().max(86400),
    })
    .optional(),
  related: z.array(key).max(10).optional(),
});
export type Lesson = z.infer<typeof lesson>;
export function replay(a: Lesson) {
  const index = (s: string) =>
    "ABCDEFGHJKLMNOPQRST".indexOf(s[0]) + 19 * (19 - Number(s.slice(1)));
  const board = Array<number>(361).fill(0),
    seen = new Set<string>();
  for (const [k, points] of [a.black, a.white].entries())
    for (const s of points) {
      const p = index(s);
      if (board[p]) throw Error("duplicate setup");
      board[p] = 1 + k;
    }
  const neighbors = (p: number) =>
    [p % 19 ? p - 1 : -1, p % 19 < 18 ? p + 1 : -1, p - 19, p + 19].filter(
      (t) => t >= 0 && t < 361,
    );
  function dead(p: number) {
    const group = new Set([p]);
    for (const x of group)
      for (const y of neighbors(x)) {
        if (!board[y]) return [];
        if (board[y] === board[p]) group.add(y);
      }
    return [...group];
  }
  if (board.some((s, i) => s && dead(i).length)) throw Error("dead setup");
  seen.add(board.join(""));
  for (const [i, s] of a.moves.entries()) {
    if (s === "elsewhere") continue;
    const p = index(s),
      side = 1 + ((i + a.first) % 2);
    if (board[p]) throw Error("occupied");
    board[p] = side;
    for (const x of neighbors(p))
      if (board[x] === 3 - side) for (const t of dead(x)) board[t] = 0;
    const hash = board.join("");
    if (dead(p).length || seen.has(hash)) throw Error("illegal continuation");
    seen.add(hash);
  }
  return board;
}
export function validate(input: unknown, seed: unknown[]) {
  if (JSON.stringify(input)?.length > 1200000) throw Error("size");
  const items = z.array(lesson).min(28).max(800).parse(input);
  const ids = new Set(items.map((x) => x.id));
  if (ids.size !== items.length) throw Error("id");
  for (const [i, a] of items.entries()) {
    if (i < 28) {
      const init = lesson.parse(seed[i]);
      if (
        a.id !== init.id ||
        a.kind !== init.kind ||
        JSON.stringify([a.black, a.white, a.first, a.moves, a.focus]) !==
          JSON.stringify([
            init.black,
            init.white,
            init.first,
            init.moves,
            init.focus,
          ])
      )
        throw Error("reserved geometry");
    } else if (
      a.kind !== "study" ||
      a.moves.includes("elsewhere") ||
      !a.whole ||
      /^go-\d+$/.test(a.id)
    )
      throw Error("study only");
    if (
      (i !== 7 && a.focus >= a.moves.length) ||
      a.related?.some((k) => !ids.has(k))
    )
      throw Error("reference");
    replay(a);
  }
  return items;
}
