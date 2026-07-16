---
name: ship-webapp
description: Scaffold and deploy small FastAPI + Vite React web apps to a VPS using uv, npm, Docker Compose, SQLite, app-local Nginx, and host Nginx SSL reverse proxy. Use when user wants to quickly create, run locally, dockerize, or deploy a full-stack web app with `front/`, `back/`, `deploy/`, FastAPI, React, Docker, Nginx, SQLite, or VPS deployment.
---

# Ship Webapp

## Defaults

Use these defaults unless the user says otherwise:

- `back/`: Python, `uv`, FastAPI, Uvicorn, SQLite mounted from `data/`.
- `front/`: Vite, React, plain JavaScript, npm.
- `deploy/`: production compose, deploy script, host Nginx template, env example.
- Docker: one backend image and one frontend image.
- Frontend container Nginx serves React static files and proxies `/api/` to backend.
- VPS host Nginx only handles SSL and reverse proxy to the frontend container.

Required layout: `back/`, `front/`, `deploy/`, `data/`, root `docker-compose.yml`, root `.env.example`.

See [TEMPLATES.md](TEMPLATES.md) for file templates and [CHECKLISTS.md](CHECKLISTS.md) for verification.

## Workflow

1. Ask only for missing facts: project name, domain, VPS SSH target, VPS path, app port, local/VPS CPU architecture, secrets.
2. Scaffold the required layout using the default stack.
3. Add root `docker-compose.yml` for local `docker compose up --build`.
4. Add `deploy/docker-compose.prod.yml` for prebuilt production images.
5. Add `deploy/deploy.sh` that builds, saves, compresses, copies, loads, starts, and health-checks.
6. Add `deploy/nginx-host.conf.template` for the VPS host Nginx site.
7. Verify locally before deploying.

Backend must expose `GET /api/health`.

Frontend Nginx must proxy `/api/* -> http://backend:8000/api/*`.

## Production architecture

```txt
Internet
  -> VPS host Nginx with SSL
  -> http://127.0.0.1:APP_PORT
  -> frontend container Nginx
  -> static React files or /api/ proxy
  -> backend container:8000
```

Production compose must bind the frontend to loopback only:

```yaml
ports:
  - "127.0.0.1:${APP_PORT}:80"
```

Never expose the app on `0.0.0.0` unless the user explicitly asks.

## Deploy behavior

Deploy script should build locally, use `docker buildx --platform linux/amd64` when architectures differ, `docker save` both images, bundle images + compose + `.env` + `data/`, `scp` to the VPS path, then remotely run `docker load` and `docker compose up -d`. Verify `/` and `/api/health`; show logs on failure. No rollback is required by default.

## VPS safety rules

Never delete files on the VPS.

Forbidden unless the user explicitly overrides: `rm`, `rm -rf`, destructive cleanup, `docker system prune`, `docker volume rm`, `docker compose down -v`, editing existing Nginx site files, removing/replacing existing `sites-enabled` symlinks, or printing `.env` secret values.

Allowed after confirmation: create one new `/etc/nginx/sites-available/<app>` file, create one new symlink in `/etc/nginx/sites-enabled/<app>`, run `nginx -t`, reload Nginx only if the test passes, create/update files inside the agreed app deploy directory, run `docker load`, and run `docker compose up -d` for the app.

## First VPS setup

Before writing host Nginx config, inspect read-only: list `/etc/nginx/sites-available`, `/etc/nginx/sites-enabled`, and nearby `/code` or `/root/code` compose files. Do not print `.env` contents.

Ask for confirmation before creating the site file or symlink. Use Certbot only after Nginx config works: `certbot --nginx -d DOMAIN`.
