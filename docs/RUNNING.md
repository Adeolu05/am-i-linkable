# Running Am I Linkable?

Everything needed to run, deploy and operate the project. For what it is and
why, start with the [README](../README.md).

## Requirements

- Node.js 22.15 or newer (tested on 24)
- pnpm 9 (`corepack enable` sets it up from `packageManager`)

## Setup (Windows / PowerShell 7)

```powershell
git clone git@github.com:Adeolu05/am-i-linkable.git
cd am-i-linkable
pnpm install
```

## Run the turnstile spike

The spike pulls the most recent ~1,000 mainnet blocks, extracts every
transaction that moves value between a transparent address and a shielded pool
(Sapling, Orchard or Ironwood), prints a summary, and writes JSON to
`data/spike/`.

```powershell
pnpm spike
```

Options (pass them after `--`):

```powershell
pnpm spike -- --blocks 200        # scan fewer blocks
pnpm spike -- --tip 3516000       # end at a fixed height, for reproducible runs
```

Data source: the [3xpl](https://3xpl.com/data/json-api) JSON API. No key is
needed: without one the spike uses the keyless sandbox (about 30 requests a
minute allowed). The client stays at about 25 requests a minute and backs off on
errors, so 1,000 blocks take around 50 minutes.
Raw block data is cached in `data/cache/`, so if you interrupt it (Ctrl+C) and
run it again, it resumes where it stopped and re-runs are instant.

Optional settings go in `indexer/.env` (copy from `indexer/.env.example`, never commit it):

| Variable | Purpose |
|---|---|
| `THREEXPL_API_KEY` | Use the keyed `api.3xpl.com` endpoint instead of the sandbox. |
| `THREEXPL_MIN_INTERVAL_MS` | Minimum delay between requests (default 2400 ms keyless, about 25 a minute; 1500 ms keyed). |

Output:

- `data/spike/summary.json`: blocks scanned, transaction classes, shield and
  unshield counts per pool, dust counts, pool migrations, round-trip
  candidates and the bucket plan.
- `data/spike/meta.json`: the k-anonymity bucket plan (prefix bits, smallest
  bucket size), in the shape the site will read.
- `data/spike/turnstile-events.json`: every turnstile event (dust flagged with `isDust`).
- `data/spike/pool-migrations.json`: shielded -> shielded pool migrations
  (stored, not matched in v1).

## Running the collector

The collector keeps a rolling 30-day window of turnstile events in Postgres
(Neon). It reads public chain data only.

### Environment variables

Names only; put the values in `indexer/.env` locally (see
`indexer/.env.example`) or in your host's secret settings. Never commit them.

| Variable | Used by | Purpose |
|---|---|---|
| `DATABASE_URL` | backfill, start | Neon **pooled** connection string. |
| `DATABASE_URL_UNPOOLED` | migrate | Neon **direct** connection string (Neon recommends it for migrations). |
| `THREEXPL_API_KEY` | backfill, start | 3xpl JSON API token. Optional (falls back to the rate-limited sandbox). |
| `THREEXPL_DUMPS_KEY` | backfill | 3xpl dumps token. Optional (without it the backfill uses the JSON API only). |
| `INTERVAL_MINUTES` | start | Minutes between cycles (default 10). |
| `SNAPSHOT_MIN_MINUTES` | start | Minimum minutes between rebuilds of the public snapshots (default 30). |
| `THREEXPL_MIN_INTERVAL_MS` | backfill, start | Minimum gap between 3xpl requests (default 1500 ms with a key, 2400 ms without). |
| `DATA_SOURCE` | start | Where blocks come from: `3xpl` (default) or `zecblock` (ZecBlock's public API, no key). Leave unset unless switching on purpose. |
| `ZECBLOCK_MIN_INTERVAL_MS` | start | Minimum gap between ZecBlock requests (default 500 ms). Their terms ask users not to send excessive automated requests. |
| `EMPTY_START_DAYS` | start | How many days back the collector starts when the database is empty. Default: 30 with ZecBlock (it rebuilds the whole window by itself), 0 with 3xpl (start near the tip, after the dump backfill). |

### Locally (PowerShell 7)

```powershell
pnpm install
pnpm --filter indexer migrate     # create or upgrade the tables
pnpm --filter indexer backfill    # last 30 days: daily dumps, then the API up to the tip
pnpm --filter indexer start       # collector loop; Ctrl+C stops after the current cycle
pnpm --filter indexer start -- --once   # a single cycle, then exit
```

The backfill is resumable: re-run it after an interruption and it continues.
Downloaded dumps are cached (checksum-verified) in `data/3xpl-dumps/`.

Each cycle checks the last 10 stored block hashes for reorgs, adds new blocks
in one transaction, prunes data older than 30 days once a day, refreshes the
bucket plan and stats in the `meta` table, and logs one line. Between cycles
it holds no database connections, so Neon can scale to zero.

### On Railway

1. Create a service from this GitHub repo.
2. Set the builder to Dockerfile with path `indexer/Dockerfile`, and leave the
   root directory as the repo root (the image builds the pnpm workspace).
3. Add the variables above in the service's Variables tab.
4. Run migrations once, either locally with `pnpm --filter indexer migrate` or
   as a one-off Railway command: `node --import tsx src/migrate.ts`.
5. With `DATA_SOURCE=zecblock` there is no backfill step: on an empty
   database the collector rebuilds the 30-day window itself (see "Rebuilding
   an empty database" below). With 3xpl, run the backfill once (locally is
   fine; it writes to the same database).
6. Deploy. The container runs `start` as a non-root user and stops cleanly on
   SIGTERM during redeploys.

To build the image yourself: `docker build -f indexer/Dockerfile -t am-i-linkable-indexer .`

### Rebuilding an empty database

If the database is lost or replaced, run the migrations and start the
collector with `DATA_SOURCE=zecblock`. Finding the tables empty, it looks up
the first block of the last 30 days from block times (a few dozen requests)
and reads forward from there, 500 blocks a cycle with no pause between cycles,
until it reaches the tip. Nothing depends on 3xpl, whose data stops at block
3,684,206.

This is slow on purpose: one request per block, at least 500 ms apart. Blocks
arrive about every 25 seconds (measured on ZecBlock, December 2026), so 30
days is about 104,000 blocks and the rebuild takes 14 hours or more. While it
runs, the site shows what has been loaded so far and its "data paused" notice
names the newest deposit it has. Tell ZecBlock before a planned rebuild; it is
a month of our normal traffic in one day. `EMPTY_START_DAYS=0` skips the
rebuild and starts near the tip (the site then fills up over 30 days).

### Monitoring: when the data stalls

The data counts as stalled when the collector's last publish or the newest
deposit is more than 3 hours old. In 30 days of data the longest quiet gap
between deposits was 27 minutes, so 3 hours of silence is a real stall. Two
things watch for it:

- **An uptime service on `/api/health`** (the fast one). The page answers 200
  while the data is fresh and 503 when it has stalled or cannot be read. Point
  the service at `https://am-i-linkable.vercel.app/api/health` with a plain
  HTTP(S) check every 5 minutes: anything but 200 is "down". The exact address
  matters, since query parameters are refused. A healthy answer is cached for
  up to an hour, never past the moment the data would turn stale, so checks
  this frequent do not keep the database awake. An outage of the database
  itself can therefore take up to an hour or so to show.
- **The `monitor` workflow (GitHub Actions)**, a second opinion from outside.
  It runs `apps/web/scripts/check-freshness.mjs`, and once a day the full
  privacy audit, against the live site. It asks for an hourly run, but GitHub
  starts scheduled runs when it has room: from 23 to 26 December 2026 they came
  4 to 8 hours apart. GitHub notifies the repository owner about a failed run
  (check that notifications for Actions are on).

After a deployment that adds `/api/health`, it answers 503 until the collector
has published once with the new code, because the stats file does not yet say
when the newest deposit was made.

When it fails:

1. Read the collector's log on Railway. `source has not processed block N yet,
   waiting` means the block source is behind; `cycle failed: ...` names the error.
2. Check the source itself (for ZecBlock: is `https://api.zecblock.com/v1/blocks?limit=1`
   moving?). If it is down for long, the other source can be selected with
   `DATA_SOURCE`, if it is working.
3. While you fix it, the site keeps answering from the data it has and says
   so after 6 hours ("Data paused"). You can switch the workflow off in the
   Actions tab to stop its notices, and on again afterwards.

GitHub switches scheduled workflows off after 60 days without activity in a
public repository; it sends a notice first, and one click turns them back on.

## Database egress (read this before running things locally)

Neon's free plan meters data sent **out of** the database (5 GB a month).
The production design keeps that small:

- The collector loads the 30-day window into memory **once** at startup, then
  updates it from the blocks it fetches. Snapshots are rebuilt from
  memory (no database reads) at most every `SNAPSHOT_MIN_MINUTES`, and only
  when something changed. The bucket plan comes back as per-prefix counts, not
  hashes, and writes use no `RETURNING`.
- Each web server instance checks a snapshot's ETag at most every 5 minutes
  and downloads a body only when the ETag changes (the small brotli copy, unpacked
  once). Responses are plain JSON; Next.js and Vercel compress them once.

**Local runs against the production database count toward the same quota.**
A collector start reads about 4–5 MB (the one-off window load); a backfill or
a full snapshot rebuild reads more. Avoid running them casually.

**Design work without the database:** save the current snapshots once, then
start the web app in fixture mode. It serves the saved files and never
contacts Neon.

```powershell
pnpm --filter indexer export-fixtures      # one small read (~0.6 MB) into data/fixtures/
$env:SNAPSHOT_FIXTURES_DIR = "../../data/fixtures"
pnpm dev
```

`SNAPSHOT_FIXTURES_DIR` is resolved from `apps/web`. Leave it unset in production.

Without database access, save the same files from the public API instead
(about 4 MB, once): `node apps/web/scripts/save-fixtures.mjs`. They are the
responses every visitor gets.

## Website database role (read-only)

The website reads Postgres as `web_readonly`, a login role that can only
`SELECT` from `snapshots` (the pre-built, pre-compressed public payloads the
collector writes each cycle). Its sessions are read-only by default, and it
cannot create tables or read anything else.

```powershell
pnpm --filter indexer create-web-role
```

This creates the role (using `DATABASE_URL_UNPOOLED`), re-applies its grants,
writes the pooled read-only connection string to `apps/web/.env.local` as
`DATABASE_URL_READONLY` (gitignored), and verifies that SELECT works while
INSERT, UPDATE, DELETE, CREATE and reads of every other table are refused. It never prints the password
or the URL. Re-running it is safe; it only re-applies grants.

**Rotating the password:**

```powershell
pnpm --filter indexer create-web-role -- --rotate
```

This sets a new random password, rewrites `apps/web/.env.local`, and verifies
again. Then copy the new `DATABASE_URL_READONLY` from `apps/web/.env.local`
into your web host's environment settings and redeploy the site. The old
password stops working immediately, so update the host straight away.

## Other commands

```powershell
pnpm test        # vitest in every package
pnpm typecheck   # tsc in every package
pnpm dev         # web app on http://localhost:3000
pnpm build       # web app: two builds for the CSP script hashes (see below)
pnpm --filter indexer create-web-role -- --verify   # read-only check of the web role
```

The web app's scripts (`apps/web/scripts/next.mjs`) run Next.js with
`NEXT_TELEMETRY_DISABLED=1`. `pnpm build` builds twice with one build id: the
first build is read to collect the SHA-256 of each inline script, the second
serves them in the Content-Security-Policy. If the hashes cannot be collected
or the builds differ, or if plain `next build` runs, scripts fall back to
`'self' 'unsafe-inline'` with a warning in the build log, so a deploy never
ships pages its own CSP would block. `privacy-audit.mjs` fails on that
fallback. On Vercel, keep the default build command (it runs `pnpm build` in
`apps/web`).

## Credits

Live chain data comes from [ZecBlock](https://zecblock.com), via its free
public API (`DATA_SOURCE=zecblock`). History before block 3,684,207 and the
backfill come from [3xpl](https://3xpl.com), via its free sandbox JSON API.
Thank you to both teams.

