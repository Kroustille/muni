# Automatic deployment to a single server

Continuous deployment of Muni to one Linux server running Docker, behind a reverse proxy that
terminates HTTPS. For a manual setup without GitHub Actions, see [docs/deploy.md](../docs/deploy.md).

```
Internet ──443──▶ reverse proxy (e.g. Caddy), on the external Docker network `edge`
                    ▼
                  muni:3000  ── app (ghcr.io/kroustille/muni:<sha>)
                    │
                    ├── migrate  (runs `node dist/db/migrate.js up`, then exits)
                    ├── db       (postgres:16-alpine, volume `pgdata`)
                    └── backup   (nightly pg_dump into ~/muni/backups, 7 days kept)
```

Nothing in the stack publishes a port on the host: only the reverse proxy faces the internet.

## How a deploy happens

1. A push to `main` runs **CI** (`.github/workflows/ci.yml`): checks, unit and integration tests,
   e2e and, next to them, its `docker` job, which builds the image and pushes it to
   `ghcr.io/kroustille/muni` without a tag (by digest). Once all of them are green, its `publish` job
   tags that same image `:<short sha>` and `:latest`. A red CI tags nothing and deploys nothing: at
   most it leaves an untagged version in the registry, which no deploy can name.
2. When CI succeeds on a push to `main`, **Deploy** (`.github/workflows/deploy.yml`) starts:
   - copies `deploy/docker-compose.yml` to `~/muni/` on the server;
   - pins `IMAGE_TAG=<short sha>` in `~/muni/.env`;
   - `docker compose pull` then `up -d`: `migrate` applies pending migrations, and the app only
     starts once they succeeded;
   - removes older Muni images, then waits for `<SITE_URL>/api/health` to answer 200.

**Roll back** (or redeploy any published version): Actions → Deploy → Run workflow, with the short
sha of a commit whose CI was green. Migrations only move forward: rolling back past a migration
needs a manual `node dist/db/migrate.js down` in the `migrate` container first.

## One-time setup

1. **DNS**: an A (and AAAA) record for the app's host name, pointing at the server.
2. **Reverse proxy**: on the `edge` network (`docker network create edge`), forwarding the host name
   to `muni:3000`. With Caddy:

   ```caddy
   muni.example.com {
   	encode zstd gzip
   	# The largest legitimate request is a sync push of 500 records.
   	request_body {
   		max_size 10MB
   	}
   	# The app sends its own security headers; these apply to its answers (not to proxy 502s).
   	header {
   		X-Robots-Tag "noindex, nofollow, noarchive"
   		-Server
   	}
   	reverse_proxy muni:3000
   }
   ```

   Keep access logs off, or strip query strings from them: the sign-in links carry one-time tokens
   (`/auth/verify?token=…`). Keep `/envies/*` paths out of them too: a shared wishlist link is its
   own key, in the path.

3. **Server**, as the deploy user (in the `docker` group):

   ```sh
   mkdir -p ~/muni/backups && chmod 700 ~/muni
   cp /dev/null ~/muni/.env && chmod 600 ~/muni/.env
   # then fill ~/muni/.env from deploy/env.example
   ```

   `ALLOWED_EMAILS` must list who may create an account: anyone else typing an address gets no
   sign-in link (the form answers the same, so it reveals nothing).

4. **GitHub** (Settings → Secrets and variables → Actions):
   - secrets `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY` (a private key allowed for that user only);
   - variable `SITE_URL` (e.g. `https://muni.example.com`): the deploy workflow stays off until it is set;
   - environment `production` (created by the first deploy): restrict it to the `main` branch, and add
     a required reviewer if deploys should wait for a click.

   The deploy logs in to GHCR with the workflow's own token for each pull, then logs out.

## Partage de la liste d'envies

The owner can share the books marked « Pas encore chez moi » through one private link
(`/envies/…`). Every link is derived from `SHARE_LINK_SECRET`; the database keeps only a hash of
it.

- **Format**: at least 32 random bytes, base64 or base64url (43 characters or more). Generate it
  with `openssl rand -base64 32` and paste the output whole into the stack's `.env`.
- **When**: put it in `.env` **before** the deploy that ships sharing. Without it (empty or
  invalid) sharing stays off: deploys stay green, the app logs `wishlist sharing disabled` at
  start-up, Réglages › « Liste d'envies » says sharing is off, and every `/envies/…` answers 404.
- **Check it is there without printing it** (the length only, from the stack's directory):

  ```sh
  docker compose exec app sh -c 'printf %s "$SHARE_LINK_SECRET" | wc -c'   # 43 or more
  ```

  After setting or changing it, recreate the app container so it reads the new value:
  `docker compose up -d --force-recreate app`.
- **Rotation**: a new value stops every existing link at once. The owner then opens Réglages ›
  « Liste d'envies » (it says the link no longer works) and generates a new one.
- **Backups**: the secret is not in the database or its dumps. Keep it with the stack's other
  secrets; a restore without it means generating a new link.

## Not indexed

Muni is a private app: every response carries `X-Robots-Tag: noindex, nofollow, noarchive`, every
page a `robots` meta tag, and `/robots.txt` disallows everything.

## Operating

```sh
cd ~/muni
docker compose ps                         # state and health
docker compose logs --tail 100 app        # app logs (also: migrate, db, backup)
docker compose exec db psql -U muni muni  # SQL shell
ls backups/                               # nightly dumps, newest last
```

**Restore a backup** (stops the app meanwhile):

```sh
cd ~/muni
docker compose stop app
gunzip -c backups/muni-YYYY-MM-DD.sql.gz | docker compose exec -T db psql -U muni -d muni
docker compose start app
```

Restoring into a non-empty database fails on existing objects: for a full restore, drop and recreate
the database first (`docker compose exec db dropdb -U muni muni && docker compose exec db createdb -U muni muni`).

**Memory**: the app is capped at 512 MB and Postgres at 256 MB (`mem_limit` in
`deploy/docker-compose.yml`), so a small server shared with other stacks keeps room for them.
