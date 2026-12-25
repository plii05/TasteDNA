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

在仓库根目录运行 `python3 scripts/prepare_release.py 5.0.0-rc.3`，把示例版本换成目标版本（不含 `v`）。脚本会同步 `lib/release.json`、两个 npm 版本文件和两份 Compose 镜像标签。检查 `git diff`，更新 `CHANGELOG.md` 和 README。选以下一种方式发布即可，无需创建发布分支。

### 从 main 直接发布

将版本改动提交到 `main`，推送的最后一条提交的第一行必须精确写为 `publish: v5.0.0-rc.3`，版本与清单保持一致。也可以在合并 PR 时将合并提交标题设置为这一行。普通提交、PR 描述以及提交正文中的示例不会触发发布。

### 从 GitHub 页面发布

如果版本改动已在 `main`，打开 [TasteDNA CI](https://github.com/plii05/TasteDNA/actions/workflows/ci.yml)，点击 **Run workflow**，选择 `main`，填写完整标签。默认只试打包，可在运行页面下载 `TasteDNA-candidate`。勾选 **创建标签并发布到 GitHub Releases** 后运行才会写入仓库。

以上两种方式都会先测试和打包。发布前再次核对 `main` 仍指向本次测试的提交，然后创建标签并在同一次运行中上传附件。仅最后的发布任务有仓库写权限，无需配置个人令牌。

### 已有 Git 推送权限时

也可以在版本改动合入后，从已验证的提交直接推送标签。

```sh
git switch main
git pull --ff-only origin main
tag="v$(node -p "require('./lib/release.json').version")"
git tag -a "$tag" -m "TasteDNA $tag"
git push origin "refs/tags/$tag"
```

### 发布结果与重试

- `v5.0.0-rc.3`、`v5.0.0-beta.1` 等带预发布后缀的标签会创建 **Pre-release**，保留最新正式版。`v5.0.0` 等无后缀的标签发布为正式版。发布正式版前请完成验收。
- [GitHub Releases](https://github.com/plii05/TasteDNA/releases) 提供离线版、静态站点、源码三个 ZIP，以及 `checks.json` 和 `SHA256SUMS`。下载到同一目录后可运行 `shasum -a 256 -c SHA256SUMS`。
- 版本或校验不符、已存在的标签指向其他提交、同名草稿都会阻止发布。临时故障可重跑失败任务。流程可复用同一提交上的同名标签，不会移动标签或覆盖已发布版本。若 `main` 在测试期间有新提交，请检查新提交后重新运行。
