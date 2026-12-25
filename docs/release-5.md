# TasteDNA 5.0.0-rc.1 · 发布验收记录

2026-12-25 · 基于 4.9.0-beta.1 · API /api/v1 · 数据库迁移至 015

**结论为可进入试用，暂缓正式发布。** 本轮产出了单文件离线版、根目录静态站点和完整源码。GitHub、既有站点及用户数据库没有变动。正式放行还需要真实服务、浏览器和参与者证据。下列统计剔除了重复运行的测试。

## 已在本次构建验证

| 项目 | 结果 | 证据范围 |
| --- | --- | --- |
| TypeScript、Next.js、Worker、单文件 | 通过 | Node 24，类型检查、静态导出和打包成功。未部署 Worker |
| 应用自动化测试 | 964 项通过 | 961 项原有测试及 3 项新测试。另复跑 9 项社区测试，不重复计数 |
| 素材工具 | 3 项测试通过 | 另在临时目录跑通单个素材的审查、导入和修改 |
| 后端运维与作品数据 | 9 项运维、4 项作品测试通过 | FastAPI 测试客户端、真实 SQL 文件检查、模拟 pg 命令以及作品结构校验 |
| 社区、创作和同步 | 局部通过 | 8 项社区测试使用 SQLite 和 SQL 文本适配，5 项创作测试使用替身。144 份设计与 48 个历史版本完成 JS → Python → JS 往返 |
| 队列恢复 | 内存替身通过 | 4 次失败、隔离、手动重放和清理。真实 Redis 与对象存储待测 |
| 图库 | 608 张原作、48 张扩充素材 | 184,528 个原作图对中有 42 对相似候选，与既有图库审核报告一致。既有文档记录了逐对复核，本轮未重复人工判图 |
| 离线一致性 | 656 张逐字节匹配 | 两段内嵌脚本可解析，HTML 为 60,337,970 字节。PWA 清单 745 项，合计 47,649,815 字节，文件摘要和 Worker 静态副本匹配 |
| 排序与搜索 | 5 组基线复现 | 推荐、V3 排序、文本检索、反馈与探索。模拟结果有升有降，不能据此宣称真人推荐效果提升 |
| 视觉 | 清单通过 | 8 类各 25 张，合计 200 张。未向付费模型发图，尚无真实准确率 |
| 流水线 | 语法及任务依赖检查通过 | GitHub Actions 未在远端运行。CI 脚本不能代替实际运行记录 |

本次单文件 HTML 的 SHA-256 为 `d4ab7d12f97e1ff2b26eff4b5181f59b3e5d5dd105dadcc2997e2d62f5673d09`。重建可能生成不同的 Next.js 构建编号。应使用同一次构建的 dist/checks.json 核对文件，避免混用旧缓存与新脚本。

## 安装与升级

1. 离线用户先在旧版本导出个人档案、完整作品库和个人图库，保留原文件。解压后打开 TasteDNA.html。路径或浏览器变化可能隔离原有数据，导入后逐项核对收藏、作品和历史记录。
2. 静态包解压到 HTTPS 站点根目录，保留 _next、art 和 studio 等目录。先更新静态资源，再切换入口与清单。提供旧版回退目录。使用「全部工具」更新离线包。静态包不提供账号服务器。
3. 源码包可独立使用。已有项目先备份工作区，在干净分支选用一个匹配基线的补丁，先 git apply --check，成功后再 git apply。4.9.0-beta.1 用增量补丁，21300f2 用累计补丁。
4. 自托管版先备份并在隔离环境演练，保留旧镜像、配置与密钥。启动时检查 001–015 的顺序、名称和 SHA-256，拒绝缺号、修改和未知历史。4.9 到本版本没有新增 SQL。遇到迁移不匹配应停止并核对版本，避免手改已应用记录。
5. 上线前配置反向代理和安全 Cookie。应用启动后检查 live、version、health，使用两个测试账户验证注册、同步冲突、作品恢复和社区权限。异常时暂停写入，保留现场。仅在数据库兼容时切回旧镜像和旧前端。若不兼容，恢复到新环境并核对数据后再切换连接。不得覆盖唯一可用副本。

## 本地复验

在源码根目录使用 Node 24 和 Python 3.12。完整后端测试需要能安装依赖的独立环境和非 root POSIX 用户。

~~~sh
npm ci
npm run check
npm test
node --test scripts/studio-cms.test.mjs
npm run cms -- audit
npm run audit:gallery -- --check
for cmd in evaluate evaluate:v3 evaluate:retrieval evaluate:feedback evaluate:horizon
do
  npm run "$cmd" -- --check || exit 1
done
npm run build
npm run offline
npm run verify:release
python -m pip install -r backend/requirements-test.txt
python -m unittest backend.tests.test_release backend.tests.test_studio
python scripts/vision_eval.py --check-manifest
python scripts/test_postgres.py
~~~

CI 在独立环境中测试 Chromium 1440 与 390 像素视口、单文件选图码、反馈下载、网站离线安装与断网重载。复现时安装与 CI 相同的 Playwright 和 Chromium，分别运行 `python scripts/browser_smoke.py --standalone` 和 `python scripts/browser_smoke.py`。后者要求本机 8000 端口运行全新的测试栈。所有前置任务成功且标签与版本相符时，CI 才归档候选包。发布仍需要人工决定。

## 自托管配置与恢复

| 入口 | 行为 |
| --- | --- |
| GET /api/v1/live | 服务启动完成后的进程存活探针，不查询数据库 |
| GET /api/v1/version | 版本、API 前缀、预期迁移级别和渠道 |
| GET /api/v1/health | 校验 pgvector 和各类别有效索引数量。图库不一致返回 503 |
| GET /api/v1/metrics | 默认关闭，TD_METRICS=true 时输出单进程 API 请求统计。先在代理层限定运维访问。重启清零，不计四项探针 |
| 全部工具 → 版本与体验反馈 | 手动核对同源自托管版本和 608 张图库。静态与单文件模式不探测后台 |

延迟单位为毫秒，四档依次为小于 100、100 至不足 500、500 至不足 2000、至少 2000。各档独立计数。按进程抓取变化量，关注持续 503、5xx 比例上升、长延迟和积压。响应提供请求编号，统计不存 URL、账号和正文。

使用默认 Compose 数据库。选择新文件名，下面的目录应位于工作区外的加密存储中。还原脚本仅处理可信、与当前版本匹配的本地快照。在有相同角色与扩展的隔离测试栈中运行 drill。

~~~sh
mkdir -p ../td-private
python scripts/backup.py create ../td-private/pre-5.dump
python scripts/backup.py drill ../td-private/pre-5.dump
~~~

create 使用 pg_dump 自定义格式，生成仅所有者可读写的归档和摘要，拒绝覆盖。drill 校验摘要，只还原到随机新建的 td_drill 临时库，检查迁移摘要、所有有效图库 ID、扩展及关键表，再清理本次新建的库。异常中断时由运维确认是否遗留临时库。此演练不回写生产库，也不包含浏览器数据、Worker D1、密钥和对象存储。正式恢复还需抽样比对授权测试用户的作品、版本与权限，并记录恢复时间和可接受的数据损失范围。

可选缩略图服务启动后运行以下命令。持续失败 4 次的条目会隔离，先排除存储和网络故障再重放。工作进程重启时重新扫描固定图库，已生成的对象可复用。

~~~sh
docker compose -f compose.yaml -f compose.media.yaml exec -T media-worker python -m backend.media --status
docker compose -f compose.yaml -f compose.media.yaml exec -T media-worker python -m backend.media --retry-failed
~~~

## 正式发布前的未完成项

- [ ] 在隔离服务器跑通 PostgreSQL、pgvector、Redis、对象存储、备份恢复及旧库升级。核对两个独立账号的权限、并发冲突、删除和恢复。
- [ ] 运行浏览器 CI，在真实手机、Safari、Chrome 和键盘及读屏环境检查焦点、安装、更新、断网和再次联网。记录设备、版本与失败步骤。
- [ ] 按 docs/vision.md 进行经授权的 200 张真实模型人工评审。格式正确率目标至少 99%，标签准确率目标至少 85%。未经验证保留实验标识并默认关闭。
- [ ] 招募 30–100 名自愿参与者，事先确定任务、成功标准、试用时长和删除日期。完成画像、推荐、主题搜索、创建灵感板和寻找社区挑战后，在「全部工具 → 版本与体验反馈」逐项选择评分、用时或未完成。参加者可拒绝分享或退出。
- [ ] 仅收集经同意的原始反馈导出文件。每人保留一次，放在仓库外独立目录，执行 `npm run --silent evaluate:trials -- ../authorized-trials > ../trial-report.json`。脚本核对版本与字段，按当前页面随机编号去重，冲突时停止。刷新会更换编号，样本数不能直接当作独立人数。当前真人样本为 0。
- [ ] 报告每项完成数、评分和自报时长。自报过去七天曾使用只作为参考。另经同意按固定起始人群在第七天复访，分别记录实际回访和失访，明确分母。真实推荐效果可用 docs/cohort.md 的授权留出评测单独验证。
- [ ] 核对部署权限、第三方素材与代码许可、完整 CI 记录和回退演练。清除阻塞缺陷后再变更版本与渠道并重新构建验收。
