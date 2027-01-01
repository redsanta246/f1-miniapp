# Race Control 3.2 — @Formula_one_app_bot

The GitHub Pages Mini App remains independent. This Cloudflare Worker provides opt-in background Telegram messages, using an automatically provisioned SQLite-backed Durable Object. No paid server or computer is required for a small deployment on Workers Free, within its limits. The owner has configured the Cloudflare deployment; check /health for current status.

## Включение с телефона

1. Войдите или создайте аккаунт на [Cloudflare Dashboard](https://dash.cloudflare.com/). Откройте **Workers & Pages → Create application → Connect to GitHub** и подключите только репозиторий `redsanta246/f1-miniapp`.
2. Выберите ветку **master**, имя Worker **race-control-bot**, корень репозитория (пустое поле или `/`), пустую команду Build и Deploy command **npx --yes wrangler@4.102.0 deploy**. Разворачивается только `bot/worker.mjs`, а не сайт. `wrangler.toml` автоматически создаёт хранилище и Cron Trigger. Если предложен платный план, не подключайте его без собственного решения: SQLite-backed Durable Objects доступны на Free.
3. После Deploy откройте Worker → **Settings → Variables and Secrets → Add**. Добавьте:
   - `BOT_TOKEN`, тип **Secret**: вставьте токен именно @Formula_one_app_bot из BotFather. Не присылайте токен в чат, не сохраняйте в GitHub, не добавляйте к ссылкам. Если токен ранее попал в публичное место, перевыпустите его через BotFather.
   - `WORKER_ORIGIN`, тип **Text**: скопируйте опубликованный URL Worker (например, `https://race-control-bot.<your-subdomain>.workers.dev`, без `/telegram`). Сохраните/Deploy.
4. Подождите первый Cron Trigger (обычно несколько минут после распространения конфигурации; распространение триггера может занять дольше). Откройте URL Worker с `/health`. Ответ `{"service":"Race Control bot","status":"ready"}` означает, что Telegram подтвердил URL webhook. Если имя бота не совпадает или webhook указывает на другой сервер, настройка **не меняет** существующий webhook.
5. Откройте [@Formula_one_app_bot](https://t.me/Formula_one_app_bot), отправьте `/start`, затем `/subscribe` и `/status`. Убедитесь, что бот отвечает. Проверьте `/next`. Для отключения используйте `/stop`.

Не передавайте токен или скриншоты с ним. Для диагностики можно прислать только публичный URL Worker или текст статуса /health.

## Команды

- /start — справка и открытие Mini App. Не подписывает автоматически.
- /subscribe — явное включение напоминаний, по умолчанию за 30 минут до всех сессий.
- /status — состояние подписки и выбранные параметры.
- /next — ближайшая сессия по расписанию, доступна без подписки.
- /when 15 | 30 | 60 — время напоминания.
- /race — только гонки; /all — все сессии.
- /lang ru | uk | en — язык активной подписки.
- /stop — удалить подписку и её маркеры доставки.

The Worker verifies the token belongs to the intended bot (case-insensitive), derives a webhook secret from the token, registers/verifies the webhook automatically, and refuses to overwrite a webhook pointing elsewhere. Private-chat command menu is configured; an existing custom menu button is preserved. The authenticated webhook only handles private chat messages with matching sender; no group messages or broadcast without opt-in. /health reveals only setup state, not chat IDs or credentials. Internal cron and database routes cannot be called from public endpoints.

### Troubleshooting

- `configuration_required`: validate the two variables and deploy.
- `waiting_for_cron`: wait for the scheduler; check Worker Triggers.
- `wrong_bot`: token belongs to a different bot. Do not share it.
- `existing_webhook_not_changed`: an unrelated webhook exists. Verify backend ownership before replacing it. This code will not disable it automatically.
- `telegram_unavailable_or_invalid_token` / `telegram_unavailable` / `webhook_registration_failed` / `webhook_verification_failed`: check variables, Workers logs (without tokens), and Telegram availability.
- `ready`: URL registered and verified; test commands and actual delivery separately.

### Privacy and limits

Subscription data (chat ID, language, lead time and session mode) stays in the private Durable Object database, never in the public repo or Mini App. /stop deletes subscription and delivery rows; short-lived update IDs (not chat IDs) expire after two days on the next cron tick. Cloudflare may retain database recovery snapshots under its own retention policy. Blocked chats are removed automatically when Telegram reports 403. No payment, advertising or telemetry.

Uses Jolpica-F1 current and following calendar year, 5-minute checks, short schedule caching and at most 30-minute stale data during temporary API outages. A time must be provided by the source. It sends up to 20 reminders per scheduled invocation during the applicable lead window (plus a five-minute grace period). For a large public bot, implement fan-out/queues and review free-plan limits before promotion. Network failures are retried; a rare ambiguous delivery response can duplicate a message. Known successful deliveries are deduplicated. Reminders are best effort, not guaranteed to the minute. Schedule revisions after a reminder may not trigger another reminder. All displayed times use Europe/Kyiv. No live credentials or real bot messages are used by automated tests.

Run `node tests/test_bot.mjs` (Node 22+ with node:sqlite) for offline integration tests; mock Telegram/Jolpica and real SQLite. `npx --yes wrangler@4.102.0 deploy --dry-run` checks the Worker bundle (no publication).

### Status endpoint (3.2)

`GET /health` returns the service name, release, Telegram verification state, and scheduler state (`waiting`, `running`, or `stale`). It is read-only, with CORS enabled for the GitHub Pages origin. `ready` confirms registration, not subscription or delivery. `running` indicates a recent cron invocation, not successful delivery. `verification_stale` means the last Telegram check is older than 75 minutes. A rotated token or previously missing configuration returns `waiting_for_cron` until verified. `invalid_token` indicates a Telegram 401 response.

Owner recovery only: a separate temporary 32-byte random hexadecimal `SETUP_KEY` secret can enable an authenticated `POST /setup` with `Authorization: Bearer <SETUP_KEY>` to verify/initialize the webhook without delivering reminders. The endpoint is disabled by default; delete this secret immediately after recovery. Never use the bot token for this purpose. This route preserves an existing unrelated webhook.

Worker updates using the Cloudflare REST API must preserve `secret_text` bindings and the existing Durable Object namespace. The production setup key was deleted after verification.

### 3.6 profile API
POST /api/profile: actions get, save, delete (save/delete require revision). POST /api/reminders: actions get, save, disable. Both require signed Telegram initData, JSON, and the mini app origin; never put initData or bot tokens in logs. Each profile has an isolated Durable Object name and revision tombstone on deletion. Existing subscription storage and cron remain in the original singleton. No migrations or additional bindings are needed. Results notifications are explicit opt-in, matched by normalized driver/team names against published race results, and deduplicated; no backfill from races before opt-in.

## Draft event filters — do not deploy yet

This review branch advertises eventFilters=1 for explicit reminder saves. Existing subscription rows and legacy round-only payloads remain valid. An opt-in save keeps the existing numeric keys and stores the 2027 identities under event-filter:<chat> in the existing metadata store. No backfill. Missing names, ambiguous identities, cancellations and changed event names never fall through to an unrelated round for an opted-in filter. Legacy saves and unsubscribe discard the companion key.

### Release gate and rollback rehearsal

1. Keep this PR in draft. Run `BASELINE_WORKER=/absolute/path/to/4.3/bot/worker.mjs node tests/test_bot.mjs` and `node tests/test_account.mjs`. The fixture uses in-memory SQLite and mocked Telegram. Review storage/query costs and the separate result digest path before any rollout.
2. Only after separate approval, preserve a private recoverable snapshot and exact prior build. Pause scheduler and preference writes, drain in-flight calls, check subscription counts and reconcile active deliveries before switching. Do not infer event IDs from old round numbers. If renumbering overlaps a live marker, keep scheduling paused until affected sessions and retries have passed or been explicitly reconciled.
3. Rehearse on disposable data first. Compare subscription and preference rows before resuming. Each eligible session reserves round and event aliases together before sending. Pending and unknown acknowledgements suppress retries within the two-day retention period. This can miss a message. Explicit API errors may retry. This is not exactly-once delivery. Round reuse can suppress a different event. Old round-only markers cannot protect a moved event on their own.
4. On rollback pause again, drain, reconcile opted-in filters against the actual schedule and active markers before reverting. The old worker ignores event IDs. Never resume ambiguous mappings automatically. Archive and invalidate companion metadata before old writes so a later upgrade cannot revive stale IDs. Preserve subscriptions and current delivery markers, never restore an older delivery log over newer sends. Compare counts and filters again. Require fresh opt-in after rollback. No automated production migration or cleanup is authorized.

### 5.7 Smart Notifications — offline rehearsal only

Keep #16 in draft. This adds no endpoint, binding, client feature or production migration. The only database opened by the rehearsal is SQLite in memory. Node 24, from the repository root, with the 5.6 release available locally:

```sh
scratch=$(mktemp -d)
git show be10c0509d8e5476cf29f54d1ba523ffc3e34984:bot/worker.mjs > "$scratch/baseline.mjs" &&
BASELINE_WORKER="$scratch/baseline.mjs" node tests/test_bot.mjs &&
node tests/test_account.mjs
```

Without BASELINE_WORKER the cross-version checks are skipped. Expect HOLD for intentionally ambiguous fixtures, then PASS for numeric rollback, interruption, repeat runs, opt-out and Kyiv time. No external transport is needed. Do not supply real records to this fixture.

**Decision gates for a separately approved migration**

1. Pause scheduling and preference changes, drain pending calls, keep opt-outs authoritative and capture a protected consistent snapshot. Verify the exact prior build. Compare subscription keys, language, lead, mode, preferences, opt-in timestamps, pending calls and delivery history. Counts alone cannot prove equivalence.
2. Default to no migration. The fixture assumes explicit independent confirmation of both the old binding and the provenance of its sent marker. A current schedule, a matching circuit or a round alone is insufficient. Check for orphan or malformed rows, conflicting evidence, partial schedules, cancellations, multiple visits, reused rounds and expired markers. Hold affected batches without writes or sends. Only aggregate reason counts may leave the review. Resolve by explicit confirmation or waiting for the ambiguity to clear.
3. The synthetic case covers one confirmed race-only favourite per subscriber, a move from 9 to 11, no digests and a fully known delivery history. Preserve the numeric fallback for the confirmed new round. Bridge confirmed sent markers across the original round, event identity and new round with the original expiry. Never extend retention, copy a stale retry, or overwrite a newer state. For a reused round, an old marker can suppress a different race. Do not resume during that collision. Pending, unknown and retry states require reconciliation. Rehearsal uses a single local transaction and verifies interruption and a second pass. This is not a transaction guarantee on a deployed Durable Object.
4. Keep eligibility in UTC. Reject missing starts. Verify the Kyiv spring gap, repeated autumn hour, date rollover and lead boundary. A repeated civil time is not a delivery key. Recheck current consent after draining. Removing a subscription twice must remain safe. Never restore a deleted subscription from a snapshot.
5. For rollback, pause and drain again. Reconfirm round assignments and marker provenance. Keep current numeric filters and delivery tombstones, invalidate companion filters, then test the exact prior build against the staged copy. Reconcile current consent before resuming. A later upgrade requires explicit confirmation again. After a failed transaction with no external effects the original rows must match exactly. After successful sends rollback must preserve the newer delivery history.

**Still blocked for deployment.** Result digests use a separate round-based path. Transport uncertainty, retention beyond two days, a reused round during an active marker, resubscription after deletion of delivery history, old clients replacing event filters, and multi-event reconciliation require separate decisions. The rehearsal cannot certify live storage, exactly-once delivery or unseen historical mappings. No production access or activation is part of this review.
