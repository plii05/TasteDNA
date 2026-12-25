# 可选的图库缩略图服务

基础部署直接读取随应用分发的 WebP。需要减少图库列表的图片传输量时，可额外运行 Redis、缩略图任务进程和 S3 兼容存储。它们只处理 `lib/art.json` 中已登记的公共图库图片。Redis 中的任务只含作品 ID。个人参考图、审美码和档案都不会进入这条处理流程。

## 在本机启用

主项目的 `python3 scripts/init_env.py` 会自动为 Redis 和对象存储生成不同的随机密钥。不要把该文件提交到版本库。首次构建会从 GitHub 拉取固定版本的 MinIO 源码并下载 Go 依赖，需要联网并预留几分钟编译时间。使用以下命令构建并启动。

```sh
docker compose -f compose.yaml -f compose.media.yaml up -d --build
docker compose -f compose.yaml -f compose.media.yaml ps
```

任务进程复用应用镜像，启动时将 608 个图库 ID 放入 Redis 去重集合。进程按比例把图片缩小到最长边 400 像素，编码为 WebP 并写入私有桶。对象名包含源文件内容摘要和处理版本。进程重启时会重新检查全库，已有对象会被跳过。服务暂时不可用时，任务进程按 1 至 30 秒退避重试，连续失败 4 次的图片会被隔离。

## 检查交付

向应用地址发送 `GET /api/v1/thumbnails/f3992`。如果使用默认端口，可运行以下命令。

```sh
curl -fsS -D - -o /dev/null http://127.0.0.1:8000/api/v1/thumbnails/f3992
```

- 响应头 `X-TasteDNA-Image: thumbnail` 表示返回来自对象存储的缩略图，可缓存 1 小时。
- 返回 `original` 表示服务未启用、缩略图尚未生成或存储不可用。此时返回随应用分发的原图，可缓存 30 秒。未命中对象时会尝试补入队列。
- 未登记的作品 ID 返回 404。查看任务异常可运行 `docker compose -f compose.yaml -f compose.media.yaml logs --tail 30 media-worker`。

## 接入自有服务

增量 Compose 用于本机演示。它不发布 Redis 或 MinIO 端口，演示应用和任务进程共用此独立 MinIO 实例的管理凭据。对外部署时请改用私有桶与受限凭据，使用受保护的连接。在应用和 `python -m backend.media` 任务进程中分别设置以下环境变量。

| 变量 | 用途 |
| --- | --- |
| `TD_REDIS_URL` | Redis 连接地址。使用专门的数据库和访问凭据。 |
| `TD_S3_ENDPOINT` | S3 兼容服务地址。使用 AWS S3 默认地址时省略。 |
| `TD_S3_REGION` | 桶所在区域，默认 `us-east-1`。 |
| `TD_S3_BUCKET` | 私有桶名称。 |
| `TD_S3_ACCESS_KEY`、`TD_S3_SECRET_KEY` | 应用读取 `gallery/` 对象，任务进程需读取和写入。两者均需能区分对象不存在和访问被拒绝。 |
| `TD_S3_CREATE` | 仅本机示例任务进程设为 `1`。自有服务请预先创建私有桶并省略此项。 |

默认 HTTP 路由没有提供上传功能，也不会向浏览器发送桶凭据或直连对象存储的 URL。缩略图可以由任何能访问图库接口的人查看。替换图库后应同步重建应用和任务进程。旧对象不会自动删除，可按实际保留策略清理。
