FROM node:24-bookworm-slim AS web
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY app ./app
COPY lib ./lib
COPY scripts/simulate.ts scripts/pwa.mjs ./scripts/
COPY public ./public
COPY tsconfig.json next-env.d.ts next.config.mjs ./
COPY docs/gallery-audit.json docs/performance.json docs/rank-v3.json docs/feedback-eval.json docs/horizon-eval.json docs/retrieval-eval.json docs/advisor-replay.json ./docs/
RUN npm run build:static

FROM python:3.12-slim-bookworm
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY backend/requirements.txt ./backend/
RUN python -m pip install --no-cache-dir -r backend/requirements.txt
COPY backend ./backend
COPY --from=web /app/lib/*.json ./lib/
COPY --from=web /app/out ./out
RUN mkdir public && ln -s ../out/art public/art
USER 10001:10001
EXPOSE 8000
CMD ["python", "-m", "uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log"]
