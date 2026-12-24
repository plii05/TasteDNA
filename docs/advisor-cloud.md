# 自托管版的可选云端点评

默认关闭。公开静态站和离线版使用本机分析，均不检测外部接口。以下开关只对运行 FastAPI 的自托管版生效。

## 配置

1. 按[自托管部署说明](server.md)创建私有的 `.env`。仅在服务端填写 `TD_OPENAI_API_KEY`，并将 `TD_ADVISOR_MODEL` 设为该项目可用且支持图像输入的 OpenAI Responses 模型标识。请勿把密钥放进网页、发布包或仓库。
2. 确认使用范围与费用后设置 `TD_ADVISOR_ENABLED=true`。个人服务可先注册账号，再设 `TD_ALLOW_REGISTRATION=false` 关闭公开注册。为这个用途单独配置可用额度和外部请求限额。不要记录请求体或将请求体转发到监控服务。
3. 在项目目录执行 `docker compose up -d --build --wait`。刷新首页并登录，进入作品点评页。配置齐全时网页的 `tastedna-server` 声明才会出现 `advisor` 标记。配置检查不会主动请求模型，实际可用性取决于模型权限、网络和配额。
4. 如需停用，将 `TD_ADVISOR_ENABLED` 改回 `false`，从环境中移除密钥并重新创建应用服务。

## 单次点评

用户明确同意这一次提交后，浏览器向同源的 `POST /api/v1/advisor` 发送一张 JPEG 预览图、语言、目标、问题和简短的视觉特征摘要。请只提交有权交给服务商处理的图片与文字。图片里的可见文字、人物及手写信息也会出现在预览图中。

- 请求必须有有效登录会话、`X-TasteDNA` 及与当前账号匹配的 `X-Profile-Owner`。服务端只接受 JPEG 数据 URL，最长 1,500,000 个字符。禁止外部图片链接。问题最多 240 字，摘要最多 900 字。
- 服务器仅处理长边不超过 2048 像素的提交图片，重新编码为长边不超过 960 像素的 JPEG，剥离元数据。提交内容不会写入本站档案或互动日志，也不会附带账号、照片名或历史笔记。每次请求独立处理。
- 模型请求固定发往 OpenAI 的 [Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create)，使用[图像输入](https://developers.openai.com/api/docs/guides/images-vision?api-mode=responses)和 `store=false`。这项设置不承诺第三方零留存。请按服务商政策及所用账号的设置评估。模型按实际调用计费，客户端中止不保证已经发送的请求停止计费。
- 同一账号每分钟最多 3 次，全站每分钟最多 12 次，共享 PostgreSQL 计数。通过身份和同意检查后即计数，含无效图片或模型失败。限频不能替代支出控制。
- 上游网络超时设置为 30 秒，不自动重试或跟随重定向。返回值仅含点评纯文本。模型不可用时可继续用本机分析。

## 验证

在已安装后端测试依赖的环境中运行 `python scripts/test_postgres.py backend/tests/test_advisor.py`。测试使用独立数据库并替换模型连接，覆盖开关、权限、同意、限频、图片校验、元数据剥离、异常与正常响应。不会使用订阅账户或发起真实付费请求。
