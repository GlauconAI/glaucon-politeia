# Contrappunto 执行与独立复核接口候选

基于已合并提交 `e3734ffc656560be49be11a6f63bdf4eae807c41` 的隔离 worktree。候选保存在隔离分支；未部署、未读取生产凭据、未修改现役任务与调度。

## HTTP 合同

现有 `authenticateAgentClaimRequest` 校验 Bearer token；复用 default snapshot key configuration。Registry 当前 Project Owner 由服务端读取，不接受请求体自报权限。

- `GET /api/concerto/work-items/:id/execution-evidence`：当前 Owner／本任务执行人／规划指定复核人。返回 `{workItemVersion,evidence}`。
- `GET /api/concerto/work-items/:id/execution-context`：同一参与范围，原子返回 `{plan,revision,items}`，严格限定任务当前所属 Project、Milestone 和规划成员。仅请求任务含 title、description、acceptanceCriteria、evidence、progress；其他成员只含 id、version、state、assignedAgentId、milestoneRef、projectKey、空 evidence。`progress` 为当前任务自己的 execution_checkpoint 事件数据数组；未登记时为空数组。
- `POST /api/concerto/work-items/:id/execution-review`：仅任务规划指定的、使用本人凭据认证的独立复核人；authenticated actor 必须等于 reviewerAgentId 且不得等于执行人，Owner 也不能代报。严格请求体：`expectedVersion,decision:accept|rework,reviewerAgentId,submissionDigest,evidenceUrl,summary,idempotencyKey`。https 证据地址、64位小写十六进制摘要、非空摘要、最长128字符幂等键。

Evidence 每条固定输出 `{id,label,url,createdByAgent,createdAt}`，按 id 排序；createdByAgent 无值时为 null，createdAt 是数据库返回的原始时间字符串。业务证据表没有逐版本列；这是当前有效证据集合与原子读取的当前 workItemVersion 绑定，不声称历史版本快照。

Submission 摘要为 UTF-8 SHA-256，输入 `{id,version,evidence}` 所有对象 key 递归按字典序排序；数组维持上述排序，JSON 不加空白。Python 对等编码必须 `sort_keys=True,separators=(',',':'),ensure_ascii=False`，勿转换 createdAt 字符串或丢弃 null。

## 原子性与复核信任

新增 migration `20261203000200_concerto_execution_review.sql`。两个 security-definer RPC 固定 search_path=pg_catalog、显式 `auth.role() is distinct from 'service_role'` 拒绝；public/anon/authenticated 不获 EXECUTE 或任何表权限。

读取为 STABLE 单一语句快照。写入按规划全局锁、DML 表意向、幂等键锁、任务行、规划行顺序校验；复核人必须仍是规划中的独立复核人，状态必须 review，版本与证据必须完全一致。HTTP 服务计算规范摘要，RPC 在行锁内比较计算所用的证据 JSON，封闭读取后更改窗口。

由规划指定的复核人以本人认证提交结果；服务端在锁内核对规划、执行人与复核人。此窄封装经核验后调用既有 command 的 Owner 分支，仅授予当前任务本次 review 结果转换，不赋予复核人通用 Owner 权限。复用既有 agent command 在同一 SQL 事务内 add_evidence + transition，accept→done，rework→in_progress；事件保存 reviewerAgentId/submissionDigest/summary 等来源。任一步失败整体回滚。

成功操作仍保存在既有 operations 表，不增加第二业务状态。HTTP repository 先读取原操作并核对完整请求指纹；SQL 再次锁内检查以应对并发重放。完全相同重放返回原结果，改变请求或撞 key 拒绝。

## 已观察验证

- TDD：新测试先因 execution-route 模块不存在失败，然后实现；新10项与既有兼容项合计28项通过。
- `tsc --noEmit` 通过；新路由、repository、schema、测试 scoped ESLint 通过。
- `python3 scripts/contrappunto/verify-execution-review.py`：隔离临时 PostgreSQL，26组检查通过，实际复用旧 agent command 函数；包括第二次写入强制失败后的全部回滚、接纳、退修、重放、权限与漂移。临时容器清理完毕。
- SQL 使用最小兼容替身表，不代表完整生产数据库迁移演练。生产部署与端到端 host 验收仍未执行。

## 原子领取、续接与提交

Migration `20261203000300_concerto_execution_custody.sql` 新增唯一服务角色可调用的 `apply_concerto_execution_custody`，仍使用既有 claims、events、operations 记录，不创建第二份任务状态。

`POST execution-claim`：严格 `{expectedVersion,expectedPlanRevision,idempotencyKey,previousClaimId?,expectedClaimVersion?,leaseSeconds?,progress?}`。lease 900–3600秒，默认1800。只有真实任务执行人可领取；Owner 无法借此领取他人任务。核对规划版本、成员、全部前置任务 done、任务版本及既有低风险、显式启用、路径、动作和批准策略。不自动启用策略。

旧通用 claim RPC 会全局 sweep expired claims，故本接口只适配其 exact-task 插入和事件合同，不调用全局 sweep。已有 active claim（即使过期）不删除、不释放、不重领。首次从 ready 领取；退修后的 in_progress 仅在存在与当前版本、规划复核人精确一致的 authenticated rework receipt 且没有 active claim 时领取同一任务的新 lease，不临时转 ready，不复活 completed claim。

带 previousClaimId 的请求只能续期同一任务、同一执行人的尚未过期 active claim，必须精确 claim version。复用旧 renew RPC。progress 仅续期可带，最长16000字符，原子写入本任务 execution_checkpoint 事件并在上下文中返回；不借续期扩大授权。正常任务 item version 未因 heartbeat 改动；claim version 增加。返回 `{claim:{id,version},workItemVersion}`。

完全相同的 claim 请求可幂等重放，但重放也必须证明原 claim 仍 active、未过期、版本与任务版本/规划修订未漂移，不能借旧 receipt 复活执行。

`POST execution-submit`：严格 `{expectedVersion,claimId,expectedClaimVersion,summary,evidenceUrl,artifactSha256,idempotencyKey}`。本人 active claim、任务与 claim 双版本、https 地址、64位小写 artifact SHA 必须齐全。在同一事务调用旧 complete claim RPC→review，再对它刚创建的唯一证据行绑定 SHA label 并追加 before/after 审计；不进入 done。摘要同样包含 immutable SHA。任何一步失败整笔回滚；原提交成功后完全相同重放返回原结果。

已在隔离 SQL fixture 实跑：未完成前置拒绝、错误 actor 拒绝、CAS 冲突、唯一 active claim、领取重放、续期 checkpoint、缺少 SHA 拒绝、提交进入 review、本人复核拒绝、指定复核人退修、同任务新 lease、过期续期/重新领取拒绝。没有调用全局 sweep，也没有操作生产。

SQL fixture 使用原 claims 完整表和索引、原 claim policy 约束及路径验证 helper、实际 command/renew/complete/read-operation 函数。items/events/evidence 仍是兼容简表，其中 evidence 保留 removed_at/removed_by，已验证软删除证据不出现在摘要输入。`--fixture-only` 输出单行自有容器 metadata，等待 stdin EOF 后清理，供 HTTP+repository 实际集成 canary 复用。

## Planned completion 防绕过

Migration `20261203000400_concerto_planned_completion_guard.sql` 保留原公开 agent command 签名，将原实现重命名为私有 helper 并撤销 service_role 的直接 EXECUTE。对已纳入 milestone plan 的任务，通用 Agent done 转换（包括 Owner 兼执行人）必须具有当前事务内精确 item/reviewer/version/project 授权 stamp；仅经过锁内独立身份核验的 review RPC 在转换前设置，随后恢复。未经规划的旧任务仍沿用原行为；历史成功请求的精确幂等重放不创建新完成事实。

checkpoint 数组按实际 events.created_at、id 稳定正序返回。SQL 验证覆盖相同内容续期不改变最后有效进度、内容改变时正确返回新进度，且不因插入较旧时间事件改变结果。


## 成对候选集成 canary

将本仓库候选置于 `tracker/`，同一父目录放置引擎候选 `engine/`；这是跨仓库集成测试的显式前提。运行：

```sh
node_modules/.bin/vitest run --config scripts/contrappunto/vitest-canary.config.mjs
```

该测试调用真实认证 handler、repository、独立临时 PostgreSQL、持久 journal，生成真实文件并由另一身份核验内容和 SHA。覆盖领取、checkpoint、提前退出原任务续做、提交、退修、新 lease、再次提交、接纳及后继释放。Request/Response 使用本地路由适配，不启动公开服务器；host 是脚本替身，未运行真实模型或真实SDK派工。生产凭据接入、完整生产迁移演练及真实宿主验收必须另做，不能用这项测试代替。

同一任务每个新复核结果应使用独立证据 URL；同 operation 的精确重放复用原结果，不重复插入。提交复用 complete RPC 返回的唯一 evidence.id，只更新其 SHA label 并追加 metadata 审计；不再次插入同 URL，也不额外增加 Work Item 版本。该标签绑定失败时，完成 claim、review 状态、证据与操作回执全部回滚。
