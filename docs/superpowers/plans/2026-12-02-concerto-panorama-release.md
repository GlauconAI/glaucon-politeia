# Concerto 全景规划接入与发布

用户已验收交互设计并授权上线。复用现有 MilestonePlanner，不改图形视觉。

1. Work Items 筛选区增加 Milestone 选择及全景规划链接；选项来自实际规划及任务已有 milestone_ref，不混淆产品版本。保留项目、版本、milestone、active/completed 上下文。
2. 规划路由读取筛选上下文，只展示所选项目的真实已保存规划，返回原筛选列表；空规划明确提示 Agent 创建，不向生产混入模拟数据。
3. 先验证导航、项目隔离、状态保留；再完整质量门、生产迁移回滚演练和独立复查。
4. 固定发布入口更新 PR35，等待 exact head CI/Preview；依次应用001/002增量迁移并核验，按用户授权合并，等待 exact SHA 生产部署和 smoke，再浏览器验收。

不修改 Asgard 正式 Graph、任务状态或 Loop 调度。本地预览地址固定。
