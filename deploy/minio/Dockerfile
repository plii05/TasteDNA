# Local development and integration tests. Build the upstream release from
# its verified Git revision so that a registry login is not required.
FROM golang:1.25-bookworm AS builder
WORKDIR /src
RUN git clone --depth 1 --branch RELEASE.2025-10-15T17-29-55Z https://github.com/minio/minio.git . \
    && test "$(git rev-parse HEAD)" = "9e49d5e7a648f00e26f2246f4dc28e6b07f8c84a"
RUN CGO_ENABLED=0 go build -p 2 -trimpath -o /minio .

FROM debian:bookworm-slim
COPY --from=builder /minio /usr/local/bin/minio
COPY --from=builder /src/LICENSE /usr/share/doc/minio/LICENSE
ENTRYPOINT ["/usr/local/bin/minio"]
