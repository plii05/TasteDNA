# v4.0.0-beta.1 · 多模态视觉分析

## 体验与配置

在现有「AI 审美顾问」(#advisor) 展开「多模态视觉分析」。可将当前点评图加入对照，或上传 1–4 张 JPG/PNG/WebP（单张 ≤15 MB、≤4000 万像素）。本机提取配色及五项馆藏相对百分位，并估计风格；它不识别对象、实际材质或相机信息。无需账号、API 密钥、服务器或联网，不影响偏好档案。切换当前点评图或离开页面时清空临时比较。

可选云端功能默认关闭，仅支持自托管 FastAPI 模式。公开 Worker、纯静态与单文件离线版仍只调用本机分析。

1. 在自托管服务的私有 `.env`（不是 `.env.example` 或前端）填写下列配置，选用有图像输入与结构化输出/工具能力的实际模型。一个实例一次只配置一个供应商：

   ```dotenv
   TD_VISION_ENABLED=true
   TD_VISION_PROVIDER=openai
   TD_VISION_MODEL=
   TD_VISION_API_KEY=
   TD_VISION_DAILY_LIMIT=60
   TD_VISION_INPUT_USD_PER_MTOK=
   TD_VISION_OUTPUT_USD_PER_MTOK=
   ```

   `TD_VISION_PROVIDER` 可取 `openai`（OpenAI Responses API）或 `anthropic`（Claude Messages API）。将模型标识及独立的服务商 API 密钥填入空值；ChatGPT/Claude 订阅本身不是 API 额度。OpenAI 使用 [结构化输出](https://developers.openai.com/api/docs/guides/structured-outputs)，Anthropic 使用[图像输入](https://platform.claude.com/docs/en/build-with-claude/working-with-messages)及指定的报告工具。无工具实际执行。密钥、模型和端点不能由访客指定。
2. 如需费用估算，填写该模型的标准输入/输出 USD 每百万 token 费率（不填写时显示未知）；费率不是账单。请在服务商控制台设置独立预算或硬上限。
3. 执行 `docker compose up -d --build --wait`，刷新首页并登录。在多图分析中，选择用途，可填写一个问题，并选择是否附带八维偏好数值及允许短时缓存。
4. 勾选明确同意后点击发送。结果显示构图、色彩、光影、材质/纹理、情绪、风格、标签、可操作建议与多图对照。报告可导出 JSON（不含原照片、问题或档案）。模型报告可能错误，建议人工核对。
5. 如果配置不完整、账户失效、额度用尽、模型返回拒绝/不合格 JSON 或超时，云端报告不生成。本机比较仍然正常。切换服务商须刷新页面并重新同意；旧的 OpenAI 单图点评接口仍独立可用。

## API 与安全边界

- `POST /api/v1/vision`：同源 JSON、已登录且 `X-TasteDNA: 1`、`X-Profile-Owner` 匹配。请求包含 provider、1–4 个 JPEG data URL、language、goal、question（≤240 字符）、preference（null 或八项 0–1 数值）、consent（必须 true）、cache（默认 false）。provider 必须与服务器配置相同，防止确认后被切换到另一家服务商。
- 客户端仅传长边 ≤960 的重新编码预览；服务端验证实际 JPEG，禁止 URL、超限请求及超大图，再编码去除 EXIF、文件名、GPS、尾部数据。缩略图仍可能含可见个人信息，第三方留存受其政策约束。仅当用户同意后发送。
- HTTPS 请求固定发往对应提供商；不自动重试、不跟随重定向，不执行模型工具，不回显上游异常或密钥。OpenAI 使用 store=false，不保证零留存。
- 35 秒连接/读取超时；客户端 50 秒停止等待。取消不保证已发出的模型请求停止或免费。响应限制为 256 KiB、生成最多 3500 token，输出独立校验字段类型、顺序、数量、长度、标签和个性化要求。
- PostgreSQL 原子配额：每用户 3 次/分钟，全站 12 次/分钟；每用户滚动 24h 最多 12 次（全站上限更低时随之降低），全站默认 60 次/24h。通过身份及同意检查的提交（含缓存、无效图与失败）都占用提交额度。配置全站额度 1–10000。旧单图点评有独立限流，需单独考虑其费用。限流不是实际计费上限。
- 缓存默认关闭，用户可逐次选择。只在单进程内存保存报告，按账号、供应商、模型、语言、用途、问题、偏好和图片内容摘要隔离，5 分钟后不得命中；最多 64 份，过期数据在访问时清除，无跨进程共享或磁盘保存。重启后无缓存。
- `013_vision_usage.sql` 仅新增按账号、UTC 日期、供应商、模型统计的调用、失败、缓存命中、token 和估算金额。账号删除级联清除；调用时清理 30 日窗口之外的数据。失败调用或缺费率的成本标为未知，不视为零。费用按配置标准费率估算，未考虑全部缓存费率、促销或其他服务计价；请用服务商账单核对真实支出。不写入图片、问题、标签、偏好向量、账号同步或推荐记录。
- 响应 schema=`vision-1`，report.images 按输入序号排列，report.comparison 仅多图时非空，usage 是本次估算，daily 是该账号/模型当日数字汇总。返回 React 纯文本，不执行模型内容。

## 验证与发布门槛

自动回归不调用付费 API：

```sh
npm run check
npm test
python scripts/test_postgres.py backend/tests/test_vision.py backend/tests/test_advisor.py
python scripts/vision_eval.py --check-manifest
```

人工评测尚未执行。随附 [200 张分层评测清单](vision-eval-manifest.csv)，按固定 SHA-256 排序从八类各取 25 张。选择有授权、合适的评测图片后，在允许费用的测试账户上逐张用同一个供应商和模型执行；保留每次真实响应、拒绝、格式错误和超时，禁止选择性删除失败。现有图库是样本，不代表陌生用户图片。

评审员独立检查每张图的所有模型标签是否由画面支持、语义准确；不确定或错误标签记为不正确。至少第二人复核有争议的标签。每个供应商/模型单独保存评审 CSV；填写 provider、model、schema_valid (0/1)、returned_tags、reviewed_tags、correct_tags、reviewer、notes。无有效结构的行填写 0/0/0 个标签。保留原始报告以便审核且不要公开私人图片。

```sh
python scripts/vision_eval.py --prepare review.csv
python scripts/vision_eval.py --score review.csv
```

- 格式正确率 = 通过完整 schema 校验的单图报告 / 200（包含失败请求），目标 ≥99%。
- 标签准确率 = 评审确认正确标签数 / 所有有效报告中全部已审标签数，目标 ≥85%。同时披露格式正确率和标签分母；准确率不能替代召回或真实满意度。
- 另测试多图序号、对比质量、本机模式、失败回退、真实端点和安全隐私边界。测试结果不能替代真实模型/人工验收；达标并检查预算后才能将 beta 发布为正式版。
