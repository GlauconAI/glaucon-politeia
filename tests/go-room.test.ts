// @vitest-environment node
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, it } from "vitest";

const html = readFileSync("go-assets/room.html", "utf8");
import seed from "../go-assets/catalog.json";
const script = html
  .split("<script>")[1]
  .split("</script>")[0]
  .replace("null; /*GO_CATALOG*/", () =>
    JSON.stringify({ revision: 0, items: seed }),
  );
// Run the shipped lesson logic with drawing stubbed. Browser tests cover the rendered board.
it("separates setup positions and resumes each decision at its fork", () => {
  expect(
    exercise(
      `(()=>{const tree=goTree();return [tree.includes('13 条'),tree.includes('6 条'),...pairsGo.flatMap(q=>q.ids.map(i=>{goBranch(i,q.at);return [cid(),i<5?n:ply]}))]})()`,
    ),
  ).toEqual([true, true, [1, 7], [2, 7], [2, 7], [3, 7], [19, 3], [20, 3]]);
});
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
it("requires a real remote move for tenuki and restores the original match", () => {
  expect(
    exercise(
      `place(pt('K10'));place(pt('C4'));room(3);jump(7);fromHere();startDrill(1);let held=drill.setup;setAway(pt('R9'));let denied=drill.away===null;setAway(pt('D4'));startDrill(1);let anchor=[...moves];undo();let count=moves.length;returnLesson();[held,denied,anchor.includes(-1),count,n,moves.map(nameOf)]`,
    ),
  ).toEqual([true, true, false, 7, 7, ["K10", "C4"]]);
});
it("preserves setup stones without synthesizing a historical move order", () => {
  expect(
    exercise(
      `room(7);fromHere();startDrill(0);[moves.length,boards[0].filter(Boolean).length,botTurn()]`,
    ),
  ).toEqual([0, 6, false]);
});
it("round trips an off-book board and rejects corrupt continuations", () => {
  expect(
    exercise(
      `room(0);jump(4);startLab();onLesson(pt('D4'));fromHere();startDrill(1);returnLesson();[n,sandbox.moves.map(nameOf)]`,
    ),
  ).toEqual([4, ["D4"]]);
  expect(() =>
    exercise(`openDrill({id:0,ply:2,extra:[],side:0,tail:[pt('Q17')]},true)`),
  ).toThrow("illegal replay");
});
it("previews only the matching continuation during sparring", () => {
  expect(
    exercise(
      "room(3);jump(7);fromHere();setAway(pt('D4'));startDrill(1);let a=matchCourse().gh.map(x=>nameOf(x[0]));place(pt('S16'));place(pt('Q4'));[a,matchCourse()] ",
    ),
  ).toEqual([["S16", "S17", "R9"], null]);
});
it("sorts loss from the mover perspective, ignoring seed positions", () => {
  expect(
    exercise(
      `const r={start:2,cursor:6,data:[null,null,{lead:1},{lead:-1},{lead:3},{lead:4}]};const both=ranked(r);r.onlyMine=true;[both,ranked(r).map(t=>t.i)]`,
    ),
  ).toEqual([
    [
      { i: 3, loss: 4 },
      { i: 2, loss: 2 },
      { i: 4, loss: -1 },
    ],
    [2, 4],
  ]);
});
it("keeps saved attempts isolated and discards stale reviews", () => {
  expect(
    exercise(
      `place(pt('D4'));report={list:[{board:boards[0],side:0,best:pt('Q4'),actual:pt('D4')}],k:0,attempt:null};attemptMove(pt('Q4'));const reviewedPoint=report.attempt;closeReport();reply({id:job-1});[nameOf(reviewedPoint),moves.map(nameOf),report]`,
    ),
  ).toEqual(["Q4", ["D4"], null]);
});
it("replays all study branches and restores a saved ply without touching the game", () => {
  expect(
    exercise(
      `place(pt('D4'));for(let k=10;k<courses.length;k++){room(k);const a=chapter();for(const p of a.seq)tap(p);if(ply!==a.seq.length)throw Error(a.title);backHome();room(k,true);if(ply!==a.seq.length)throw Error('resume')}[atlas.length,courses.length,moves.map(nameOf)]`,
    ),
  ).toEqual([18, 28, ["D4"]]);
});
it("accepts reflected edge solutions, keeps captures and separates corner turns", () => {
  expect(
    exercise(
      `room(10);tap(pt('T7'));tap(pt('T13'));tap(pt('T12'));const k=ply;room(12);tap(pt('T15'));const z=chapter().hist[1][pt('T15')];room(13);tap(pt('T15'));[k,z,chapter().hist[1][pt('T15')],atlas[12].hist[13][pt('Q16')]]`,
    ),
  ).toEqual([3, 1, 2, 0]);
});
it("does not display imported analysis for a different move", () => {
  expect(() =>
    exercise(`parseDeep({game:gameData(0),positions:[]},1)`),
  ).toThrow("game");
});
it("ships the analysis protocol without changing model inputs", () => {
  const raw = Array.from({ length: 6 }, (_, i) =>
    readFileSync(`go-assets/engine-${i}.dat`, "utf8"),
  ).join("");
  const worker = Buffer.from(JSON.parse(raw).bot, "base64").toString();
  expect(worker).toContain('ownershipMode:n.review?"root":"none"');
  expect(worker).toContain(
    "win:s.rootWinRate,lead:s.rootScoreLead,area:s.ownership",
  );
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
