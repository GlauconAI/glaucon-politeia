# Milestone 主导的任务与交付合同

状态：实现候选，未上线。Glaucon 3113/3115 已批准统一改造；不包含替项目决定 M4 内容、替换现役执行账或切换调度。

## 唯一关系

Project → Milestone → Work Items。Milestone 保存目标、范围（goal）、负责人、整体验收标准。版本是交付记录，沿用 observatory_project_versions.milestone_ref；一个阶段可以有多个版本，不创建映射表。文档修订、规划乐观锁修订和软件 SemVer 保持不同含义。适配器的 milestoneRevision 是规划记录乐观版本，绝不能代填现役 approved Plan 的 plan_revision。

任务归属以 Work Item.milestone_ref 为主；规划 tasks 描述当前执行集合、复核和依赖，不复制任务状态。保存规划原子绑定/移除这些任务的阶段，并写已有任务审计和乐观版本；明确冲突、活跃任务/claim 拒绝。未在当前规划内但仍标注同阶段的任务继续显示在任务列表，不静默删除或当作当前必需任务。

## Agent 接口

沿用当前认证和 Registry Project Owner；不增加权限或用户编辑规划表单。候选原生工具 concerto_list_milestone_plans / concerto_save_milestone_plan 使用同一接口。正常 Agent 操作走 typed 工具；下文 HTTP 路径描述实现合同，不授权绕过工具与凭据边界。

1. `POST /api/concerto/work-items`：`projectVersionId` 可省略/null，`versionBindingKind` 默认为 optional；底层复用已有 backlog 作技术兼容，不表示阶段待批准。required 必须指定版本。幂等键、身份和范围不变。
2. `GET /api/concerto/milestone-plans?projectKey=...`：完整返回该项目阶段规划和乐观 revision。
3. `POST /api/concerto/milestone-plans`：原 plan/expectedVersion 合同；tasks 可为空，允许先保存目标再拆分。可选 status 为 planned/active/review/done；旧记录缺状态显示未登记，不推断。done 需要非空 tasks 全部 done，及 acceptanceEvidenceRef；负责人记录真实验收结论，机器仅检查结构和任务事实，不冒充语义复核。修改后读取最新任务修订。
4. 产品版本沿用现有受控维护入口的 milestoneRef 关联交付所属阶段；本候选不新增原生版本 CRUD 工具。普通建任务和开工无数字版号要求。既有版本发布验证不删除。

## Contrappunto 接入

`lib/observatory/contrappunto-milestone-source.ts` 的 `readMilestoneWork(request,input)` 复用现有 HTTPS Concerto request 合同，读取阶段计划→项目完整 Milestone Work snapshot（原接口 opt-in schemaVersion=milestone）→重读计划。漂移/缺任务/真实 Milestone 不匹配/跨项目/依赖环均拒绝；返回 exact milestoneRevision、snapshotRevision 和 Work Item.version；扩展快照保留原绑定接口使用的 snapshot_revision，不另造不兼容的摘要。旧 strict v1 snapshot 不变，新快照额外包含 canonical milestone_ref。版本不参与可执行性判断。

这是只读适配候选，不是第二个执行器、不是运行中的插件工具。返回 executableIds 仅为依赖候选；真正派工必须继续经过原授权、暂停、claim/占用及写前版本复验。all tasks done 只代表任务完成；milestoneComplete 仅依据已登记的阶段验收状态。接回、提交复核、后继推进的极简引擎整体接入按原下一阶段实施，本次不偷换现役 M4 Graph/Ledger。

## Sinfonia 影响边界

- Concerto：列表/看板/详情/全景、Agent 创建/规划接口及数据库一致性是本次代码改造面。
- Contrappunto：新增只读阶段消费适配；现役无以产品版号作为通用派工条件，因此不批量删原保护。后续统一执行循环消费同合同。
- Maestro/项目规划：项目负责人把 Panorama/Roadmap/Plan 中阶段目标及交付映射对齐到上述关系，保留既有授权和结果门。不重建 Work。
- Partitura/Handbook/相关 Agent 操作说明：正式发布后同步“阶段是主组织、版本是交付”的解释；候选未部署前不把新接口写成已可用。涉及受保护正源由原 Owner/Steward 对账。
- Motivo：素材/设计修订号、工程 Git/tag、文档版本不属于本次替换范围。Armonia 权责、Trasporto 迁移、账号、模型、宿主均不改。

## 迁移与恢复

增量迁移 20261203000100；不改既有历史版本。check/apply/status 入口为 scripts/observatory/deploy-concerto-milestone-first.ts，固定目标、3秒锁等待、30秒语句超时，check 总是回滚。生产新规划条数须 fresh-read，不引用旧“为空”。

迁移先审查已有 JSON 成员与任务归属一致性；任何 NULL/矛盾归属/跨项目/重复记录都拒绝并输出限定标识。只读审计 SQL 为 scripts/observatory/check-concerto-milestone-first.sql。旧保存接口无法修复任务阶段时，应由原 Owner 经已有受控任务更新修复，或单独准备经验证的兼容修复步骤；不能反复调用旧规划保存假装已同步，不新增假的迁移 Agent。无冲突才应用。原 ID、状态、既有证据不重写。

保留技术 backlog 存储是兼容措施；页面不把它展示为阶段待批准。正式去掉底层必填版本列需另一轮兼容迁移，本轮不做破坏性删列。

恢复：本迁移只增强保存合同；旧应用拒绝新状态字段，不可在已有新格式记录后盲目回滚应用。用向前修复，保留历史和审计；未应用时可放弃候选而不影响生产。上线、生产迁移、现役调度切换分别记录，不互相替代。

## 发布后的操作说明同步

插件候选0.3.0提供两个阶段工具；未安装或热加载前，不能宣称当前 Agent 已有工具。网站/迁移先就绪，再安装精确插件候选并按官方 reload 入口激活，不更改凭据。需要新工具的现有 allowlist 精确增补，不能用通配符扩权。同步 concerto-work-tracker Skill 时增加：读取阶段→绑定 Work Items→保存规划→按新版本回读；超时先read，不盲目重复save（规划修订用于防重，不另造票据）。阶段目标及真实版号仍由项目Owner决定。

锁序：规划在任何任务行锁前取得普通 ROW EXCLUSIVE 表写锁，避免与现有执行绑定的 SHARE ROW EXCLUSIVE 表锁形成等待环；复用原规划 advisory 和任务行锁，不引入独立协调服务。
