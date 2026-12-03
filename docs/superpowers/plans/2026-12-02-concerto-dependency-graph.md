# Concerto 只读任务依赖图 Implementation Plan

Goal: 在已获确认的规划页方案中显示任务依赖、状态和负责人，并交付离线预览，不发布或修改数据库。
Architecture: 复用 MilestonePlan 与 Work Items，原生 SVG 根据拓扑层级排布。前置关系是唯一顺序源，图无独立状态；无依赖只表示依赖允许并行，不代表资源允许执行。
Reuse: adapt React 与原生 SVG；不增加图形编辑库、甘特图或调度能力。

- [ ] 先测试分叉汇合、状态回读、非法依赖安全提示与任务链接。
- [ ] 添加 lib/observatory/milestone-graph.ts 的拓扑布局及 components/observatory/MilestoneDependencyGraph.tsx 的只读 SVG。
- [ ] 在 MilestonePlanner 中为保存的规划和编辑草稿复用图组件。
- [ ] 跑专项测试、类型与 lint，使用同一组件生成示例离线 HTML，桌面和手机检查截图。
- [ ] 保存候选与证据，交付预览；生产迁移、远端发布和自动执行均不属于本次任务。

## Approved interactive revision (#3065)

Replace hand-drawn SVG rendering with @xyflow/react and @dagrejs/dagre. Preserve the Work Item dependency source, reject invalid topology, disable node movement/connection editing, add view controls and click-to-inspect. Reuse the real MilestonePlanner on a development-only, explicitly enabled /work-tracker/preview route. Its isolated demo adapter saves in browser memory only; real planning auth/RPC remain unchanged. Serve with Gateway-supported background lifecycle and return a localhost address; do not deploy or merge.
