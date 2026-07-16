# Ship Webapp Checklists

## Before scaffolding

Ask for missing values only:

- Project name.
- Domain name.
- VPS SSH target, e.g. `root@72.60.94.113`.
- VPS deploy path, e.g. `/root/code/my-app`.
- App port on VPS loopback, e.g. `3000`, `8080`, `8090`.
- Local and VPS architecture. If unsure, assume deploy build platform `linux/amd64`.
- Any extra secrets needed in `.env`.

## Local verification

Run:

```bash
docker compose up --build
curl -fsS http://127.0.0.1:${APP_PORT:-3000}/
curl -fsS http://127.0.0.1:${APP_PORT:-3000}/api/health
```

If local compose is still running in foreground, use another shell or run detached:

```bash
docker compose up --build -d
docker compose ps
docker compose logs --tail=100
```

## Production compose checks

Verify:

- Backend uses prebuilt `PROJECT-backend:latest` image.
- Frontend uses prebuilt `PROJECT-frontend:latest` image.
- Backend mounts `./data:/app/data`.
- Frontend has only this port exposure pattern:

```yaml
ports:
  - "127.0.0.1:${APP_PORT}:80"
```

- `restart: unless-stopped` is present for both services.
- `.env` is copied for deploy but not committed.

## VPS read-only inspection

Safe commands:

```bash
ssh VPS_SSH 'hostname; whoami; ls -la /etc/nginx/sites-available /etc/nginx/sites-enabled'
ssh VPS_SSH 'find /code /root/code -maxdepth 2 -type f -name "docker-compose*.yml" 2>/dev/null'
ssh VPS_SSH 'docker ps --format "table {{.Names}}\t{{.Image}}\t{{.Ports}}\t{{.Status}}"'
```

Do not print `.env` contents. If checking that `.env` exists, use `ls -la` only.

## First host Nginx setup

Only after user confirmation:

1. Create `/etc/nginx/sites-available/APP_NAME` from the host template.
2. Create symlink:

```bash
ln -s /etc/nginx/sites-available/APP_NAME /etc/nginx/sites-enabled/APP_NAME
```

3. Test:

```bash
nginx -t
```

4. Reload only if test passed:

```bash
systemctl reload nginx
```

5. Add SSL:

```bash
certbot --nginx -d DOMAIN
```

## Remote deploy verification

Run on VPS:

```bash
cd VPS_PATH
docker compose ps
docker compose logs --tail=100
curl -fsS http://127.0.0.1:APP_PORT/
curl -fsS http://127.0.0.1:APP_PORT/api/health
```

Then from local or VPS:

```bash
curl -I https://DOMAIN
curl -fsS https://DOMAIN/api/health
```

## Troubleshooting

- `502 Bad Gateway`: host Nginx points to wrong `APP_PORT`, frontend container is down, or port not bound to loopback.
- Frontend loads but API fails: check `front/nginx.conf` `/api/` proxy and backend service name.
- SQLite permission errors: ensure `data/` exists on VPS and is mounted to `/app/data`.
- Wrong architecture image: rebuild with `PLATFORM=linux/amd64 deploy/deploy.sh`.
- Certbot failure: first confirm port 80 DNS reaches the VPS and `nginx -t` passes.

## Forbidden commands reminder

Do not run these on the VPS unless the user explicitly overrides the safety rules:

```bash
rm -rf ...
docker system prune
docker volume rm ...
docker compose down -v
unlink /etc/nginx/sites-enabled/...
```
