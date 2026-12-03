# Milestone 主导改造 Implementation Plan

Goal：以 Milestone 组织任务，版本只描述交付，兼容现役。
Architecture：复用规划 JSON、任务 milestone_ref 和版本 milestone_ref；不创建第二份业务状态。
Tech Stack：Next.js/TypeScript、Supabase/Postgres、现有 Contrappunto。

- [ ] 1. 增加 tests/concerto-milestone-first.test.ts 与 UI 测试，先验证缺口；运行 npm test -- tests/concerto-milestone-first.test.ts。
- [ ] 2. lib/observatory/concerto-planning.ts、components/observatory/WorkTrackerBoard.tsx、MilestonePlanner.tsx、app/work-tracker/planning/page.tsx：阶段主筛选、未分配、多交付版本、禁止误报整体完成。保持导航和既有组件。
- [ ] 3. 增量 SQL：复用现有 _save_concerto_milestone_plan 校验，原子同步明确成员归属、校验版本项目/阶段，不修改历史迁移；补事务回滚 SQL 验证。
- [ ] 4. 核对 Contrappunto 生产源并在隔离候选补适配及测试，不切换现役或派工。
- [ ] 5. 更新 Agent/API 操作合同及影响清单；跑专项、类型、lint、npm run release:verify 和 SQL 事务验证。
- [ ] 6. 独立复查候选，修复问题，封存证据。生产迁移、合并和现役切换分别按适用授权处理。
