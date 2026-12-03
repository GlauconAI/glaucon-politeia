# Milestone 主导的统一改造

授权：Glaucon Telegram 3113、3115，已确认并要求实施。

Project → Milestone → Work Items 是主组织关系。Milestone 保存目标、范围、负责人、整体验收标准；版本是该阶段的交付信息，一个阶段可以对应多个版本。复用现有 concerto_milestone_plans 和 observatory_project_versions.milestone_ref，不建第二份任务状态账或映射系统。

任务归组以 Work Item.milestone_ref 为主。保存规划须原子同步成员的 milestone_ref，并沿用现有并发版本、单领取和审计边界。未分配任务保持空值；不能仅凭标题、版号或跨项目同名阶段推断归组。历史数字版本和 ID 不变，待规划容器暂留兼容底层，不再冒充阶段未批准。

Concerto：Milestone 为主筛选，版本为辅助；切换阶段清除旧版筛选。任务卡片和详情显示阶段；全景页显示目标、验收和同阶段交付版本。Agent 规划接口保持当前认证与 Project Owner 约束。尚无完整规划时不补造目标、复核人或依赖。

Contrappunto：增加/验证消费 Milestone+Work Items 的适配合同，阶段汇总只提供可执行候选，不直接写 done 或取消现役 Graph。全部任务 done 仅表示任务完成，阶段完成仍须整体验收；版本号不作为默认开工条件。实际派工、窗口、身份、授权和占用保护保持。

迁移：新增兼容迁移；只同步明确规划成员，不从任务标题推导；冲突失败关闭并列清单。新路径未验证前不删除旧路径，不更改 M4 正式计划、Owner、任务状态、排程。验收涵盖多版本归同阶段、无正式版号可规划、未分配、跨项目拒绝、并发冲突、活跃领取保护、历史兼容及阶段不自动完成。
