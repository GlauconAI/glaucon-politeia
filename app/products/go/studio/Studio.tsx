"use client";
import { useState } from "react";
import { replay, validate, type Lesson } from "../../../../lib/go/catalog";
import seed from "../../../../go-assets/catalog.json";
import "./studio.css";
const abc = "ABCDEFGHJKLMNOPQRST",
  pos = (i: number) => abc[i % 19] + (19 - Math.floor(i / 19)),
  key = "402v:studio:1";
const blank = (): Lesson => ({
  id: "",
  title: "",
  category: "定式",
  topic: "",
  tags: "",
  kind: "study",
  label: "",
  black: [],
  white: [],
  first: 0,
  moves: [],
  steps: [],
  focus: 0,
  question: "",
  why: "",
  whole: true,
});
function download(data: unknown, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export default function Studio({
  revision,
  items,
}: {
  revision: number;
  items: unknown[];
}) {
  const [a, set] = useState(blank),
    [mode, choose] = useState("手顺"),
    [n, seek] = useState(0),
    [msg, say] = useState("点棋盘录入手顺，或先摆黑白底子。"),
    [ghost, show] = useState(true);
  const courses = validateCached(items),
    len = a.moves.length;
  function update(d: Partial<Lesson>) {
    set({ ...a, ...d });
    say("有改动 · 请保存草稿");
  }
  function save() {
    try {
      localStorage.setItem(key, JSON.stringify({ revision, a }));
      say("已保存到此浏览器 · 单个草稿位");
    } catch {
      say("浏览器禁用存储，请导出文件");
    }
  }
  function load(x: Lesson) {
    if (
      JSON.stringify(a) !== JSON.stringify(blank()) &&
      !confirm("替换当前编辑内容？请先保存草稿。")
    )
      return;
    set(x);
    seek(x.moves.length);
    choose("手顺");
    say("已载入 · 原课程未修改");
  }
  function readDraft() {
    try {
      const x = JSON.parse(localStorage.getItem(key) || "null");
      if (!x) return say("还没有草稿");
      if (x.revision !== revision) return say("基准版已变化，请先核对旧版草稿");
      load(x.a);
    } catch {
      say("草稿无法读取");
    }
  }
  function tap(s: string) {
    if (mode !== "手顺") {
      if (len) return say("先撤销手顺再改底图");
      const black = a.black.filter((x) => x !== s),
        white = a.white.filter((x) => x !== s);
      if (mode === "摆黑") black.push(s);
      if (mode === "摆白") white.push(s);
      update({ black, white });
      return;
    }
    if (n !== len) return say("回到结果图再续下，或撤销末手");
    const moves = [...a.moves, s];
    try {
      if (len >= 200) throw Error();
      replay({ ...a, moves });
      update({ moves, steps: [...a.steps, ""] });
      seek(len + 1);
    } catch {
      say("不能落子：检查占点、气、重复局面或手数上限");
    }
  }
  function exportFile() {
    try {
      const x = { ...a, label: a.title };
      if (!a.question.trim() || !a.why.trim()) return say("请补上问题和讲解");
      if (courses.some((c) => c.id === a.id))
        return say("课程编号已存在，请换一个");
      const result = validate([...courses, x], seed);
      download(result, `go-base-${revision}-${a.id}.json`);
      say(`校验通过 · ${result.length} 条，基准 ${revision} · 未发布`);
    } catch (e) {
      const issue = (e as { issues?: { path: string[] }[] }).issues?.[0];
      say(
        issue
          ? `请检查 ${issue.path.slice(1).join(".")} · 编号用小写英文开头，至少两位，正文不含链接和代码`
          : "检查棋形、手顺、自测起点和关联课程",
      );
    }
  }
  let board: number[];
  try {
    board = replay({ ...a, moves: a.moves.slice(0, n) });
  } catch {
    board = Array.from({ length: 361 }, (_, i) =>
      a.black.includes(pos(i)) ? 1 : a.white.includes(pos(i)) ? 2 : 0,
    );
  }
  const future = new Map<string, number>();
  if (ghost)
    for (let i = n; i < len; i++) {
      const s = a.moves[i];
      if (
        future.has(s) ||
        board[abc.indexOf(s[0]) + 19 * (19 - Number(s.slice(1)))]
      )
        break;
      future.set(s, i);
    }
  function field(
    k: "id" | "title" | "topic" | "category" | "tags" | "question" | "why",
    title: string,
  ) {
    const props = {
      value: a[k],
      onChange: (e: { target: { value: string } }) =>
        update({ [k]: e.target.value }),
    };
    return (
      <label>
        {title}
        {k === "why" || k === "question" ? (
          <textarea {...props} />
        ) : (
          <input {...props} />
        )}
      </label>
    );
  }
  return (
    <div className="gostudio">
      <header>
        <strong>棋室　/　编课</strong>
        <span>
          本地草稿 · {revision ? `第 ${revision} 版` : "内置基线"} · 不会上传
        </span>
      </header>
      <div className="gsgrid">
        <section>
          <div className="gsrow">
            {["摆黑", "摆白", "擦除", "手顺"].map((m) => (
              <button
                key={m}
                aria-pressed={mode === m}
                onClick={() => choose(m)}
              >
                {m}
              </button>
            ))}
            <button
              disabled={!!len}
              onClick={() => update({ first: a.first ? 0 : 1 })}
            >
              {a.first ? "白先" : "黑先"}
            </button>
          </div>
          <div className="gsboard">
            {board.map((b, i) => {
              const s = pos(i),
                j = future.get(s),
                color = b || (j === undefined ? 0 : 1 + ((a.first + j) % 2));
              return (
                <button key={i} title={s} aria-label={s} onClick={() => tap(s)}>
                  {color ? (
                    <i
                      className={"gs" + color}
                      style={{ opacity: b ? 1 : 0.48 }}
                    >
                      {j !== undefined
                        ? j + 1
                        : a.moves[n - 1] === s
                          ? "●"
                          : ""}
                    </i>
                  ) : [3, 9, 15].includes(i % 19) &&
                    [3, 9, 15].includes(Math.floor(i / 19)) ? (
                    "•"
                  ) : (
                    ""
                  )}
                </button>
              );
            })}
          </div>
          <div className="gsrow">
            <button onClick={() => seek(0)}>起点</button>
            <button onClick={() => seek(Math.max(0, n - 1))}>上一手</button>
            <button onClick={() => seek(Math.min(len, n + 1))}>下一手</button>
            <button onClick={() => seek(len)}>结果图</button>
            <button aria-pressed={ghost} onClick={() => show(!ghost)}>
              预演
            </button>
            <button
              disabled={!len}
              onClick={() => {
                update({
                  moves: a.moves.slice(0, -1),
                  steps: a.steps.slice(0, -1),
                  focus: Math.max(0, Math.min(a.focus, len - 2)),
                });
                seek(len - 1);
              }}
            >
              撤销
            </button>
          </div>
          <input
            aria-label="手数"
            type="range"
            min={0}
            max={len}
            value={n}
            onChange={(e) => seek(+e.target.value)}
          />
          <label>
            {n} / {len}　
            {n ? a.moves[n - 1] + " · 这手为什么这样走？" : "初始局面"}
            {n > 0 && (
              <textarea
                value={a.steps[n - 1] || ""}
                onChange={(e) =>
                  update({
                    steps: a.moves.map((_, i) =>
                      i === n - 1 ? e.target.value : a.steps[i] || "",
                    ),
                  })
                }
              />
            )}
          </label>
          <button disabled={n >= len} onClick={() => update({ focus: n })}>
            从此处自测
          </button>
          　自测从第 {a.focus + 1} 手开始
        </section>
        <section>
          <select
            aria-label="课程模板"
            value=""
            onChange={(e) => {
              const x = courses.find((c) => c.id === e.target.value);
              if (x)
                load({
                  ...x,
                  id: "",
                  title: x.title + " · 副本",
                  whole: true,
                  steps: x.moves.map((_, i) => x.steps[i] || ""),
                });
            }}
          >
            <option value="">从已有标准课复制…</option>
            {courses
              .filter((c) => c.kind === "study")
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
          </select>
          {field("title", "课程名称")}
          {field("id", "新编号 · 例如 straight-three")}
          <div className="gspair">
            {field("category", "分类")}
            {field("topic", "专题")}
          </div>
          {field("tags", "检索词")}
          {field("question", "局面问题")}
          {field("why", "要点与变化")}
          <details>
            <summary>视频出处与相关课</summary>
            <label>
              BV 编号
              <input
                value={a.video?.bv || ""}
                onChange={(e) =>
                  update({
                    video: e.target.value
                      ? { part: 1, seconds: 0, ...a.video, bv: e.target.value }
                      : undefined,
                  })
                }
              />
            </label>
            {a.video &&
              (["part", "seconds"] as const).map((k) => (
                <label key={k}>
                  {k === "part" ? "分 P" : "起始秒"}
                  <input
                    type="number"
                    value={a.video?.[k]}
                    onChange={(e) =>
                      update({ video: { ...a.video!, [k]: +e.target.value } })
                    }
                  />
                </label>
              ))}
            <label>
              相关课程（可多选）
              <select
                multiple
                value={a.related || []}
                onChange={(e) =>
                  update({
                    related: Array.from(
                      e.target.selectedOptions,
                      (o) => o.value,
                    ),
                  })
                }
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </label>
          </details>
          <p role="status">{msg}</p>
          <div className="gsrow">
            <button onClick={save}>保存草稿</button>
            <button onClick={readDraft}>恢复草稿</button>
            <button onClick={() => load(blank())}>新建</button>
            <button className="gsprimary" onClick={exportFile}>
              校验并导出目录
            </button>
          </div>
          <small>
            导出包含全部基线课程与新课，交审核后才可发布。勿填私人资料。预演遇到重叠时分段显示。
          </small>
        </section>
      </div>
    </div>
  );
}
const cache = new WeakMap<unknown[], Lesson[]>();
function validateCached(items: unknown[]) {
  if (!cache.has(items)) cache.set(items, validate(items, seed));
  return cache.get(items)!;
}
