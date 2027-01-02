// @vitest-environment node
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, it } from "vitest";

const html = readFileSync("go-assets/room.html", "utf8");
const script = html.split("<script>")[1].split("</script>")[0];
// Run the shipped lesson logic with drawing stubbed. Browser tests cover the rendered board.
function exercise(code: string) {
  const noop = () => {};
  const drawing = new Proxy({}, { get: () => () => ({ addColorStop: noop }) });
  const el = { value: "", getContext: () => drawing };
  return runInNewContext(
    script + "\n" + code,
    {
      document: {
        getElementById: () => el,
        querySelector: () => el,
        querySelectorAll: () => [],
      },
      window: { scrollTo: noop },
      clearInterval: noop,
    },
    { timeout: 2000 },
  );
}

it("switches between branches at the same position without moving twice", () => {
  expect(
    exercise(
      `room(3);jump(7);tap(pt('Q15'));const first=[line,n,previousFork()];jump(previousFork());tap(pt('S16'));tap(pt('R9'));[...first,line,n]`,
    ),
  ).toEqual([2, 9, 7, 3, 10]);
});
it("keeps off-book moves on a copy and rejects occupied points", () => {
  expect(
    exercise(
      `room(3);jump(7);tap(pt('K10'));tap(pt('K10'));const count=sandbox.moves.length;exitLab();[count,line,n,sandbox]`,
    ),
  ).toEqual([1, 3, 7, null]);
});
it("retains independent errors and distinguishes a hinted attempt from an independent retry", () => {
  expect(
    exercise(
      `room(1);follow();let first=question;tap(pt('S16'));quiz(0);tap(pt('Q15'));level(2);tap(pt('S16'));tap(pt('R9'));let due=stat().due;quiz(0,1);tap(pt('S16'));tap(pt('R9'));[first,due,stat(1).due,stat(0).due,stat(0).solo,stat(0).helped]`,
    ),
  ).toEqual([1, true, true, false, 1, 1]);
});
it("pins both sides of the cache contract to the shipped model bytes", () => {
  const route = readFileSync("app/products/go/route.ts", "utf8");
  for (let i = 0; i < 6; i++) {
    const hash = createHash("sha256")
      .update(readFileSync(`go-assets/engine-${i}.dat`))
      .digest("hex");
    expect(script).toContain(hash);
    expect(route).toContain(hash);
  }
});
