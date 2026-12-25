# 参与 TasteDNA 开发

用 Node 24、npm 和 Python 3.12 建立独立开发环境。在仓库根目录运行 `npm ci` 与 `npm run dev`。使用自托管服务时先阅读 [README](README.md) 和 [安全说明](SECURITY.md)。测试使用临时数据，不接入真实用户数据库。

## 改动放在哪里

| 范围 | 入口 | 约定 |
| --- | --- | --- |
| 客户端 | app/、lib/ | 页面负责交互，计算和校验写为可独立测试的函数。提供中英文本、键盘操作和离线回退 |
| 自托管 | backend/ | HTTP 路由与存储分离，沿用 /api/v1 的兼容约定。破坏性变动另设 API 大版本 |
| 数据 | backend/sql/、lib/release.json | 添加下一个连续迁移并更新 schema。历史 SQL 保持原样。补上空库和旧库升级测试 |
| 托管环境 | worker/、drizzle/ | 独立于 PostgreSQL。数据库变更与发布单独验证 |
| 内容 | scripts/studio-cms.mjs | 保留稳定 ID、授权和出处，执行素材审查、重复检测与双语校验 |

## 提交前

按 [验收步骤](docs/release-5.md) 运行相关测试和构建。提交描述列出影响的平台、复现步骤、通过和未运行的测试、数据兼容性及回退办法。UI 变更附合成资料的桌面与窄屏截图。请勿提交密钥、用户反馈、数据库副本和生成的构建目录。

仓库当前没有项目级开源许可证。提交自己有权贡献的改动，保留第三方声明。原作品授权不随代码版本发生变化，公开再分发前须确认权限。

## 发布新版本

在仓库根目录运行 `python3 scripts/prepare_release.py 5.0.0-rc.2`（替换为目标版本，不含 `v`）。此命令只同步 `lib/release.json`、两个 npm 版本文件和两份 Compose 镜像标签。检查 `git diff`，更新 `CHANGELOG.md` 和 README 中的版本说明，将改动提交并合入 `main`。

确认目标提交通过 CI 后，在该提交上推送一个新标签。以下命令从清单读取版本，避免重复输入。

```sh
git switch main
git pull --ff-only origin main
tag="v$(node -p "require('./lib/release.json').version")"
git tag -a "$tag" -m "TasteDNA $tag"
git push origin "refs/tags/$tag"
```

- `v5.0.0-rc.2`、`v5.0.0-beta.1` 等带预发布后缀的标签会创建 **Pre-release**，不会替换最新正式版。`v5.0.0` 等无后缀的标签发布为正式版。请在推送正式标签前完成验收。
- [TasteDNA CI](https://github.com/plii05/TasteDNA/actions/workflows/ci.yml) 会测试该提交，核对标签、清单与构建结果，再向 [GitHub Releases](https://github.com/plii05/TasteDNA/releases) 发布离线版、静态站点、源码三个 ZIP，以及 `checks.json` 和 `SHA256SUMS`。下载到同一目录后可运行 `shasum -a 256 -c SHA256SUMS`。
- 分支推送和 PR 不会发布。标签变动、版本不符、测试或校验失败都会阻止发布。临时故障可在 Actions 重跑失败的任务。若已有同名草稿，先检查该草稿。已发布的版本不会被覆盖，代码修正请使用新版本号。
