# Deployment guide

Two supported ways: **Docker Compose** (recommended) or **plain Node.js + PostgreSQL** on a Linux server. In both cases put a reverse proxy with **HTTPS** in front: the login cookie is marked `Secure` in production and passwords must never travel over plain HTTP.

## 1. Before you go live (checklist)

- [ ] Run the end-to-end test on a **test** database (`backend/tests/integration/e2e.spec.js`, see README) and fix anything it reports.
- [ ] `JWT_SECRET`: at least 64 random characters (`openssl rand -hex 48`). Changing it signs everyone out.
- [ ] `COOKIE_SECURE=true`, `TRUST_PROXY=true`, `NODE_ENV=production`.
- [ ] Strong database password; the database port is **not** exposed to the internet.
- [ ] Seed with a strong `SEED_ADMIN_PASSWORD`, sign in, change it, create real users (Users & Roles), then stop using the admin account for daily work.
- [ ] Settings page: company name, phone, address, invoice footer, default due days.
- [ ] Backups scheduled **and a restore tested** (section 5).
- [ ] Enter the real master data: branches, departments, employees, menu, inventory items, **recipes**, suppliers, vehicles.
- [ ] Decide the payroll rules with the company's accountant (26 working days, 1.25 overtime, absence = unpaid day are the defaults in `backend/src/services/payroll.service.js`).

## 2. Docker Compose

```bash
cp .env.docker.example .env        # edit all values
docker compose up -d --build       # starts PostgreSQL + the app (migrations run automatically)
docker compose exec app npm run seed   # once: roles, HQ branch, first admin user
docker compose logs -f app
```
The app listens on `127.0.0.1:4000` only. Put nginx in front (section 4). To update: `git pull && docker compose up -d --build` (new migrations are applied on start).

## 3. Without Docker (Node + PostgreSQL)

```bash
# server: Node 18+ (22 recommended) and PostgreSQL 14+
sudo -u postgres createdb catering_erp
cp .env.example .env        # DATABASE_URL, JWT_SECRET, COOKIE_SECURE=true, TRUST_PROXY=true, NODE_ENV=production
cd backend && npm install --omit=dev
npm run migrate && npm run seed
sudo npm i -g pm2 && pm2 start server.js --name catering-erp && pm2 save && pm2 startup
```

## 4. nginx + HTTPS (Let's Encrypt)

```nginx
server {
    listen 80;
    server_name erp.example.com;
    return 301 https://$host$request_uri;
}
server {
    listen 443 ssl http2;
    server_name erp.example.com;
    # certificates: sudo certbot --nginx -d erp.example.com
    ssl_certificate     /etc/letsencrypt/live/erp.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/erp.example.com/privkey.pem;
    client_max_body_size 5m;
    location / {
        proxy_pass http://127.0.0.1:4000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

## 5. Backups and restore

- `database/backup.sh` writes a compressed `pg_dump` daily and deletes copies older than 30 days (see the file for the cron line). Also copy the files off the server.
- Restore into an empty database:
  ```bash
  gunzip -c catering_erp_YYYYMMDD_HHMMSS.sql.gz | docker compose exec -T db psql -U postgres -d catering_erp
  ```
  **Test this on a spare machine at least once.** An untested backup is not a backup.

## 6. Operations

- Health check: `GET /api/health` → `{ "success": true, "status": "ok" }` (use it for uptime monitoring).
- Logs: `docker compose logs app` or `pm2 logs`. HTTP access logs are in Apache "combined" format; important business actions are also in the `audit_logs` table (who, what, when, IP).
- Updating: back up first, deploy, check the health endpoint, sign in. Migrations are forward-only; write a new numbered file for every schema change.
- Users who leave: deactivate them (Users & Roles). They are locked out immediately, history stays.
- Time zone: the app uses Kuwait time (UTC+3) for "today" checks. Set the server/database time zone to `Asia/Kuwait` so database-side dates (`CURRENT_DATE`) agree.

## 7. Known limits you should plan for

- Single company, single currency (KWD). VAT/tax is not modelled.
- Sessions are 8-hour JWT cookies; a password reset does not end an existing session before it expires (deactivating the user does).
- Dropdowns of customers/menu items/inventory items load up to 100 records.
- No file upload feature is used by the current modules (the `uploads/` folder is reserved).
- Reports run on live data; for very large histories add indexes/pagination as needed.
