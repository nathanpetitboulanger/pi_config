# Ship Webapp Templates

Replace uppercase placeholders before use: `PROJECT`, `DOMAIN`, `APP_PORT`, `VPS_SSH`, `VPS_PATH`.

## Root `docker-compose.yml`

```yaml
services:
  backend:
    build:
      context: ./back
    image: PROJECT-backend:dev
    env_file:
      - .env
    environment:
      DATABASE_URL: sqlite:////app/data/app.db
    volumes:
      - ./data:/app/data
    expose:
      - "8000"

  frontend:
    build:
      context: ./front
    image: PROJECT-frontend:dev
    ports:
      - "${APP_PORT:-3000}:80"
    depends_on:
      - backend
```

## `back/Dockerfile`

```dockerfile
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_SYSTEM_PYTHON=1

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/* \
    && pip install --no-cache-dir uv

COPY pyproject.toml uv.lock* ./
RUN if [ -f uv.lock ]; then uv sync --frozen --no-dev; else uv sync --no-dev; fi

COPY app ./app

EXPOSE 8000
CMD ["uv", "run", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
```

## `back/pyproject.toml`

```toml
[project]
name = "PROJECT-backend"
version = "0.1.0"
description = "FastAPI backend for PROJECT"
requires-python = ">=3.12"
dependencies = [
  "fastapi>=0.115.0",
  "uvicorn[standard]>=0.30.0",
]
```

## `back/app/main.py`

```python
from pathlib import Path
import sqlite3
from fastapi import FastAPI

DATA_DIR = Path("/app/data")
DB_PATH = DATA_DIR / "app.db"

app = FastAPI()


def get_db():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


@app.on_event("startup")
def startup():
    with get_db() as db:
        db.execute("create table if not exists notes (id integer primary key, text text not null)")


@app.get("/api/health")
def health():
    return {"ok": True}


@app.get("/api/notes")
def list_notes():
    with get_db() as db:
        rows = db.execute("select id, text from notes order by id desc").fetchall()
    return [dict(row) for row in rows]
```

## `front/Dockerfile`

```dockerfile
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
```

## `front/nginx.conf`

```nginx
server {
    listen 80;
    server_name _;

    root /usr/share/nginx/html;
    index index.html;

    location /api/ {
        proxy_pass http://backend:8000/api/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

## `deploy/docker-compose.prod.yml`

```yaml
services:
  backend:
    image: PROJECT-backend:latest
    env_file:
      - .env
    environment:
      DATABASE_URL: sqlite:////app/data/app.db
    volumes:
      - ./data:/app/data
    expose:
      - "8000"
    restart: unless-stopped

  frontend:
    image: PROJECT-frontend:latest
    ports:
      - "127.0.0.1:${APP_PORT}:80"
    depends_on:
      - backend
    restart: unless-stopped
```

## `deploy/nginx-host.conf.template`

```nginx
server {
    listen 80;
    server_name DOMAIN;

    location / {
        proxy_pass http://127.0.0.1:APP_PORT;
        proxy_http_version 1.1;
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 300s;
    }
}
```

After this works, use:

```bash
certbot --nginx -d DOMAIN
```

## `deploy/deploy.sh`

```bash
#!/usr/bin/env bash
set -euo pipefail

PROJECT="PROJECT"
APP_PORT="APP_PORT"
VPS_SSH="VPS_SSH"
VPS_PATH="VPS_PATH"
PLATFORM="${PLATFORM:-linux/amd64}"

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BUILD_DIR="$ROOT_DIR/.deploy-build"
BUNDLE="$BUILD_DIR/${PROJECT}-deploy.tar.gz"
IMAGES="$BUILD_DIR/images.tar"

mkdir -p "$BUILD_DIR"
rm -f "$BUNDLE" "$IMAGES"

cd "$ROOT_DIR"

echo ">> Building images for $PLATFORM"
docker buildx build --platform "$PLATFORM" --load -t "${PROJECT}-backend:latest" ./back
docker buildx build --platform "$PLATFORM" --load -t "${PROJECT}-frontend:latest" ./front

echo ">> Saving images"
docker save "${PROJECT}-backend:latest" "${PROJECT}-frontend:latest" -o "$IMAGES"

echo ">> Creating bundle"
mkdir -p "$BUILD_DIR/bundle/data"
cp "$IMAGES" "$BUILD_DIR/bundle/images.tar"
cp deploy/docker-compose.prod.yml "$BUILD_DIR/bundle/docker-compose.yml"
cp .env "$BUILD_DIR/bundle/.env"
cp -a data/. "$BUILD_DIR/bundle/data/" 2>/dev/null || true

tar -C "$BUILD_DIR/bundle" -czf "$BUNDLE" .

echo ">> Uploading bundle"
ssh "$VPS_SSH" "mkdir -p '$VPS_PATH'"
scp "$BUNDLE" "$VPS_SSH:$VPS_PATH/${PROJECT}-deploy.tar.gz"

echo ">> Deploying remotely"
ssh "$VPS_SSH" "cd '$VPS_PATH' && \
  tar -xzf '${PROJECT}-deploy.tar.gz' && \
  docker load -i images.tar && \
  APP_PORT='$APP_PORT' docker compose up -d && \
  curl -fsS 'http://127.0.0.1:$APP_PORT/' >/dev/null && \
  curl -fsS 'http://127.0.0.1:$APP_PORT/api/health' >/dev/null"

echo ">> Done: $PROJECT deployed on $VPS_SSH:$VPS_PATH"
```

## `.env.example`

```dotenv
APP_PORT=3000
DATABASE_URL=sqlite:////app/data/app.db
```
