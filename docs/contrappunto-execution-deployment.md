# Contrappunto 执行接口部署入口

固定入口：

```sh
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/observatory/deploy-contrappunto-execution.ts check
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/observatory/deploy-contrappunto-execution.ts status
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/observatory/deploy-contrappunto-execution.ts apply
```

仅接受 check/apply/status，默认 check。部署操作者通过现有 `GLAUCON_POLITEIA_ENV_FILE` 指向既有环境文件，入口在内部读取；不得在参数、输出、报告中传递数据库地址或凭据。

## 边界

- 生产目标同时使用既有 `assertProductionSupabaseTarget` 与严格 URL/查询参数校验；固定既有 Supabase Project，拒绝其他主机、用户、DB 或查询覆盖。
- 精确固定 migrations 20261203000200/00300/00400 文件名、SHA-256 和 history.name/statements 字节；拒绝部分批次、重号和不一致历史。必须先有001。
- check 在一个显式事务中执行三项迁移和历史写入、完整目录/权限核验、真实当前生产表结构上的 probe，再强制 rollback；已安装批次同样运行 rollback probe。
- probe 只创建事先碰撞检查过的新用户、版本、项目和两个任务，使用真实规划保存与 claim-policy RPC。依次验证依赖阻塞、领取/续期/提交/独立复核、Owner绕过拒绝、私有 helper ACL、唯一 active claim索引、幂等重放和审计。没有替换表或函数，没有访问或推进 M4。
- 对实际业务表、凭据主体表做整行（包括时间戳）哈希前后核对；check 额外核对迁移历史原样恢复。并发真实写入导致哈希变化会 fail closed，而不是覆盖或恢复那些新事实。
- PostgreSQL identity sequence 的已分配编号不随事务回滚；check 可能产生编号空隙，不重置任何共享 sequence。结果显式报告 `sequenceCountersMayAdvance:true`。
- 3秒锁等待与30秒语句超时作用于迁移事务。预先进行原生 savepoint 的只读事务 COMMIT 健康验证；预期权限错误通过 postgres.js 子事务隔离。
- apply 事务内核验后才提交；提交后再次 status 级目录和历史核验、通知 PostgREST。提交后复核异常输出专用 committed 提示，禁止当作未提交盲目重试。
- Catalog 核验四个公开 RPC 和私有 helper 的 security-definer、固定 search_path、类型、volatility、源码 hash、PUBLIC/anon/authenticated/service_role ACL，及既有 RLS/表ACL/唯一索引/active-claim trigger。逐项表 privilege 检查，不使用逗号集合。

此实现阶段没有读取生产环境值或运行生产 check/apply；生产演练、最终独立审查、发布质量门与应用由主任务执行。
