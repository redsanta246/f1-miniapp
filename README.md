# Race Control — F1 Mini App 3.5

Обновление существующего проекта `redsanta246/f1-miniapp` (исходный коммит
`3eea86c94857a947f13cd6a913a7a7458bd052f2`). Обычный статический сайт,
без сборки и без платного бэкенда.

## Новое в 3.5 — Race Control Analytics

- Паддок → Сравнение: пилоты, конструкторы, напарники и рекорды. Графики
  официальных очков и мест в зачёте, классификаций гонок, квалификаций и
  стартовой решётки. Пропуски не заменяются нулями.
- Парный счёт по сессиям учитывает только численно классифицированные
  результаты обоих участников. Для конструктора берётся лучшая позиция
  его пилота; напарники сравниваются только за выбранного конструктора.
- Очки в профилях и истории карьеры теперь строго из итоговых зачётов,
  в том числе с учётом исторических отброшенных результатов; до 1958 года
  у конструкторов нет зачётных очков. При нескольких исторических зачётных
  записях одного конструктора показывается самая высокая, без суммирования.
  Карьерные суммы F1DB обозначены отдельно.
- Рекорды всех 77 сезонов или выбранного года по данным F1DB, равные
  значения делят место. Исторические очки не нормализуются.
- Атлас: победы, Гран-при с подиумом, первым местом на стартовой решётке и
  быстрейшим кругом; фильтрация по конфигурации или всему автодрому.
  Участник засчитывается один раз за этап; быстрейший известный круг
  сравнивается строго в рамках одной конфигурации и не выдаётся за
  официальный рекорд.
- Компактный воспроизводимый индекс 1172 классификаций:
  `python tools/build_analytics.py`. Нет нового платного API или сервера.
- Новые результаты скрываются режимом без спойлеров до отдельного явного
  открытия истории.

## Новое в 3.4 — Race Control Paddock

- 921 пилот, 187 конструкторов и 1 152 записи шасси из архива 1950–2026:
  поиск по сезону или по всей истории, открытие сезона из профиля.
- История карьеры с официальными итогами сезонов. Результаты по этапам
  с переходом в архив уик-энда, отдельные спринты и сохранение классификаций.
- Самостоятельный каталог болидов: сезоны использования, конструктор,
  состав конструктора в сезоне и ссылки на другие шасси. Фотографии
  только при подтверждённой свободной лицензии из соответствующей статьи.
  Источник не связывает каждую гонку и пилота с конкретным шасси;
  показатели конструктора не выдаются за показатели машины.
- Индекс воспроизводится через `python tools/build_paddock.py`, без нового API.
- Режим без спойлеров скрывает итоги остальных сезонов и сводную карьерную
  статистику; каждый сезон открывается отдельно.

## Что изменилось

- Новый мобильный интерфейс, интерактивные мини-схемы трасс, обратный отсчёт
  до известного времени старта и корректное межсезонье.
- Все годы с 1950-го, поиск по трассе, стране и названию GP (включая популярные
  русские и украинские названия), фильтры по датам, прогресс сезона.
- Уик-энд со всеми сессиями, которые предоставляет Jolpica: практики, квалификация,
  спринт, гонка. Время Europe/Kyiv с DST.
- Полный личный и командный зачёт, очки, отставание от лидера, победы.
- Полная классификация гонки, времена/статусы финиша и быстрый круг (если доступны).
- Персональная ссылка на гонку или на сезон: HTTP(S), сохранение на устройстве,
  удаление, официальный F1 TV и поиск официальных источников/хайлайтов.
- 26 замкнутых геометрий трасс. Исправлены Monaco, Red Bull Ring, Miami и Madring.
  Добавлены Bahrain, Jeddah и Imola. Исходный интерактивный 3D-рендерер сохранён.
- Telegram SDK, ready/expand, BackButton, виброотклик, адаптация к нативной теме
  и safe areas. Тёмная и светлая темы работают также в браузере.
- Кэш ответов Jolpica, повторное использование запросов, обработка недоступности
  сети/API, метка времени данных. Настройки и ссылки не удаляются при очистке кэша.
- Никаких бот-токенов, API-ключей, регистрации, серверных данных пользователя.

## Новое в 2.1

- Таймер до ближайшей сессии уик-энда, а не только гонки.
- Избранные Гран-при с фильтром в календаре (локально на устройстве).
- Режим без спойлеров: скрывает подиум, результаты и зачёты до явного открытия.
- Экспорт будущих сессий в файл .ics с напоминаниями за 30 минут. Импортируйте в системный
  календарь вручную: сам Mini App не отправляет push-уведомления, а импорт зависит от телефона.
- Отдельные результаты квалификации (Q1/Q2/Q3) и спринта, загружаемые по запросу.
- Возврат к приложению после паузы обновляет устаревшие данные без потери открытой карточки.
- Резервный поиск расписания текущего и следующего сезонов при пустом/недоступном endpoint.
- GitHub Actions: проверка логики и мобильный браузерный тест с фиктивными спортивными данными.

## На телефоне (Termux)

1. Скачайте `f1-miniapp-v2.1.zip` в папку Download.
2. Откройте Termux. Если доступ к Download ещё не выдан, выполните
   `termux-setup-storage` и подтвердите разрешение на телефоне.
3. Проверьте чистоту рабочей копии:

```sh
cd ~/projects/apps/02-f1
git status --short
git log -1 --oneline
```

Если `git status --short` показал ваши незакоммиченные изменения,
**остановитесь**: сначала сохраните их коммитом или перенесите архив в отдельную папку.
Если HEAD отличается от указанного исходного коммита, сравните файлы перед распаковкой.

Если рабочая копия чистая и основана на исходном коммите:

```sh
git branch "backup/f1-before-v2-$(date +%Y%m%d-%H%M%S)"
unzip -o ~/storage/downloads/f1-miniapp-v2.1.zip -d .
git status --short
git diff --stat
```

Предварительный просмотр: `python3 -m http.server 8080`, затем в браузере телефона
открыть `http://127.0.0.1:8080`. Остановить сервер Ctrl+C.

Публикация (только когда проверите внешний вид и функциональность):

```sh
git add index.html tracks.js tracks.json tools tests README.md .gitignore
git diff --cached --stat
git commit -m "Upgrade F1 mini app to Race Control v2.1"
git push origin master
```

GitHub Pages продолжит использовать прежний адрес. В Telegram можно закрыть
и заново открыть Mini App, чтобы обновить кэш страницы. BotFather, Web App URL
и токен менять не требуется.

## Проверка

```sh
node tests/test_logic.cjs
python3 tools/import_geojson.py
python3 tools/build_tracks_js.py
```

Для браузерного end-to-end теста (при наличии Python Playwright и Chromium):

```sh
python3 tests/test_app.py
```

В браузерном тесте используются **синтетические данные**, не настоящие результаты гонок.
Он проверяет календарь, связку вкладок, интерактивную 3D-схему, ссылки, зачёты,
светлую тему и офлайн-кэш. Функциональные тесты без браузера прошли.
В GitHub Actions настроен браузерный E2E тест. Проверка внутри реального Telegram Android/iOS остаётся отдельным ручным шагом.

## Данные и лицензии

- Расписание / зачёты / результаты: [Jolpica-F1](https://github.com/jolpica/jolpica-f1).
- Характеристики: Wikipedia API. Исторические конфигурации и текущие схемы могут
  отличаться. Прыжки высоты в 3D условные; это не телеметрия.
- Исходные координаты: © OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright).
- Дополнительные координаты GeoJSON: [Tomislav Bacinger, f1-circuits](https://github.com/bacinger/f1-circuits),
  MIT, коммит fda4a2f74728fa033c81ba8d3b628966a4a095d2. Исходные GeoJSON и лицензия
  в `tools/geojson/`. `import_geojson.py` проверяет замыкание и отклонение
  длины от исходного справочника (допуск 3%). Измеренная геометрическая длина
  является приближением, а не официальной длиной трассы. У текущих конфигураций
  возможны изменения.
- Сайт не связан с Formula 1, FIA или издателем спортивных прав.
- Личные ссылки хранятся только локально; приложение не генерирует и не ищет
  нелегальные трансляции.
- Кэш спортивных данных помогает без сети после хотя бы одного успешного запроса.
  При первом запуске для получения расписания нужны интернет и работоспособный API.

## Race Control 3.0 — historical archive and Paddock

- 1,172 championship GPs, 1950–2026 inclusive. 78 circuits and 160 source layouts. Exact event-to-layout mapping from F1DB, including the two different Bahrain/Sakhir configurations in 2020. No modern layout silently substituted for an archived GP.
- Historical course length, turns, direction, race distance/laps and available schedule; historical race classification, qualifying (including historical single-session formats), starting grid, fastest laps, practice, sprint, pit stops, and standings after rounds where recorded. Missing archival records remain missing.
- Compact per-year gzip JSON; latest modern browsers decompress only the selected season. Cache Storage (where available) retains downloaded immutable season data. App continues using Jolpica for current/upcoming seasons and falls back to available archive.
- Paddock: searchable season drivers/constructors, career and season statistics, championship progress chart, two-driver comparison, season cars and lineups, local followed profiles and personalized results feed. Free Wikimedia thumbnails are fetched only where a corresponding article/photo and license are verified; otherwise the profile shows initials and a Wikimedia photo link for cars.
- RU / UK / EN UI language selector; source names and some external-source text remain in the original language. Spoiler mode gates classification, season standings and Paddock. Local favorites, themes and links remain on your device.
- Race Control 3.1: Telegram reminder links on the home and settings tabs. Deploy-ready Cloudflare Worker for @Formula_one_app_bot with explicit opt-in, three languages, selectable lead time/session filter, next-session command, automatic protected webhook registration and private SQLite storage. Requires initial owner deployment and secret configuration; no live bot claimed. [Mobile setup guide](bot/README.md).

### Reproducible sources and limitations

Historical statistics derived from [F1DB v2026.23.0](https://github.com/f1db/f1db/releases/tag/v2026.23.0), Marcel Overdijk and contributors, **CC BY 4.0**, snapshot through Dec 6 2026. Source archive f1db-csv.zip SHA-256: 4507ecb6ccdaba59a65432bcf2645bee9473a5d7ee04e70295c420a57a353780. Extract it and run `python tools/build_archive.py /path/to/f1db-csv`. Source CSV rows are compacted, mapped and reformatted. License: tools/LICENSE-F1DB.txt.

Historical circuit paths from [julesr0y/f1-circuits-svg](https://github.com/julesr0y/f1-circuits-svg), Jules Roy and contributors, **CC BY 4.0**. Paths and season metadata from the minimal source set are recorded in tools/historical-circuits.json; they are sampled, normalized and rendered as interactive extruded schematic ribbons. Multi-contour crossover variants are joined near the source crossover; the small disconnected outline artifact in Nürburgring's old layout is excluded. No survey-grade elevation, buildings, exact road width, start/finish or real animation direction are claimed. License: tools/LICENSE-historical-circuits.txt. All 1,172 recorded events have a matching layout, not necessarily measured terrain. Future configurations are based on catalogued layouts only.

Run `node tests/test_archive.cjs` to verify coverage, all compressed seasons, distinct era/round variants, source counts and reminder time windows. Run existing logic and browser regressions as documented above.

## Race Control 3.2 — сервер и диагностика

- Worker `race-control-bot` развёрнут на Cloudflare. Токен добавлен владельцем как Secret; Telegram подтвердил webhook.
- В настройках Mini App отображается текущий статус подключения Telegram и недавнего запуска планировщика; кнопка повторной проверки и обработка недоступной сети. Статус соединения не означает, что конкретный пользователь подписан.
- Диагностика API не раскрывает секреты, чат-ID или данные подписок. Опциональный внутренний запуск настройки защищён отдельным случайным секретом `SETUP_KEY`, который отсутствует в рабочей конфигурации после настройки.
- При следующих публикациях Worker сохраняйте существующие secret bindings. Mini App по-прежнему публикуется GitHub Pages независимо.

## Race Control 3.3 — Circuit Atlas

- Паддок → Трассы: атлас 78 автодромов, 160 конфигураций и 1 172 заархивированных этапов. Поиск, фильтр по сезону, сортировка, фильтр по нескольким конфигурациям, порционная выдача карточек.
- Интерактивный 3D-просмотр каждой из 160 конфигураций, исторические годы использования и характеристики конкретного выбранного Гран-при. Из Гран-при можно перейти к истории автодрома, из атласа — к точному этапу.
- Сравнение конфигураций: два независимо нормированных контура, длина и количество поворотов выбранного этапа и последнего архивного этапа второй конфигурации. Это сравнение формы, не геодезическая накладка. Сведения только из F1DB, геометрия из лицензированного архивного набора.
- Атлас работает на имеющихся локальных данных, без новых серверов, подписок или платных API. Не подключать платные продукты без согласия владельца. Рельеф, ширина дороги, старт и движение условны.
- Встроенный полноэкранный режим 3D-просмотра (в пределах окна Telegram/браузера), с выходом кнопкой или Escape; все интерактивные функции сохранены. Камера автоматически подбирает масштаб и центр по проекции внешних границ трассы, чтобы обычный масштаб не обрезал конфигурации. Проверки охватывают 186 моделей, несколько размеров экрана и углов обзора.

### 3.6 — Personal profile and notifications
- In Telegram Settings, opt into syncing favorite Grands Prix, drivers, teams, language, theme, vibration and spoiler settings. The initial cloud copy can be restored or merged explicitly; subsequent device changes use a three-way merge and revision checks. Custom stream URLs remain local. Sync can be paused or the cloud copy deleted without deleting local settings.
- Bot notification settings are independent: choose language, lead time, sessions, favorite GP filter and optional result messages for favorite drivers/teams. Result messages contain spoilers, use published classifications, and are matched by normalized names; save the settings again after changing favorites. Historical name aliases and delayed or unavailable classifications may prevent matches.
- Server authenticates Telegram launch data via HMAC, rejects expired/invalid data, isolates each profile in the existing SQLite Durable Object namespace and stores only synced fields. No new paid product or binding. Reopen Telegram if authorization expires.

### 3.7 — Race Replay and race analysis
- Every completed archived event can open the start/finish comparison from F1DB and pit-stop notes where recorded. Grid-to-finish difference is **not** an overtake count.
- For completed races from 1996, request lap timings from the public Jolpica Ergast-compatible endpoint. The client merges individual timing records across pages (100 entries per request), validates season, round and date, and aborts when leaving details. It limits request rate, honors throttling, caches six completed downloads locally, and does not fetch every historical race in bulk.
- Race Replay plays published lap positions and per-driver lap times, with manual lap seeking, playback speed and two-driver position charts. Positions correspond to completion of the corresponding lap, not live GPS or exact simultaneous gaps. Missing records remain missing.
- Compare best and median lap times and median paired lap deltas; optionally exclude the recorded pit lap and next lap. Pit chronology comes from F1DB/Jolpica where available; duration is as published, not inferred tire change duration. No tire compounds, safety-car flags, GPS or invented telemetry.
- 3D viewers retain all verified archive geometries, gain an explicit orbit toggle, improved road-edge lighting and an approximately 30 FPS animation cap with limited pixel density for mobile efficiency. Elevation and demonstration marker remain schematic. No new services, keys or paid APIs.
- Sources and limits: [Jolpica lap endpoint](https://github.com/jolpica/jolpica-f1/blob/main/docs/endpoints/laps.md), [pagination](https://github.com/jolpica/jolpica-f1/blob/main/docs/README.md), [rate limits](https://github.com/jolpica/jolpica-f1/blob/main/docs/rate_limits.md).

### 3.8 — Statistics & Intelligence
- Paddock → Analytics: compare two independently selected historical Grands Prix across all 77 seasons and open them directly. Compare published winners, podiums, grid, race length, maximum laps, best recorded lap, pit stops and common drivers. Race lengths and times from different layouts/eras are not direct car-performance comparisons.
- Championship: display up to five drivers or constructors using exact official F1DB round-by-round standings, points, rank or difference from the leader; select a round for details. Keep the best numerical position for duplicate constructor entries, never sum standings; no assumed zeros before participation; missing records stay missing. Pre-1958 constructor standings are correctly unavailable.
- Teammates: compare shared sessions for the same constructor, race/grid/qualifying/sprint H2H, raw paired classification points and median qualifying/fastest-lap differences. Qualifying laps are compared only in the same common phase (Q3/Q2/Q1 or single format); ambiguous shared-car/duplicate points are excluded. Not adjusted for fuel, weather or race strategy.
- Career charts: year-by-year official standing, starts, wins, podiums, championship points and driver win rate. Gaps are not interpolated. Points across different rulesets are not directly comparable. Team circuit history uses a 13,334-row reproducible index from the actual archived classifications (python tools/build_intelligence.py); counts events with result records, not inferred individual starts. Filter by circuit and configuration.
- Favorites: independent library of saved GPs, drivers and constructors across seasons, plus selected-season results feed with spoiler gating. Existing local/Telegram sync keys and consent remain unchanged.
- Offline: a versioned same-origin-only service worker caches an atomic static shell; settings can explicitly save/delete archived seasons using the existing archive cache. Only validated seasons are cached, no signed Telegram payloads, external APIs, streams or private data intercepted. Requires browser Service Worker/Cache Storage support, first online load and sufficient storage; browser storage can be evicted. Live data and cloud sync still need network.
- No additional server, subscription or paid API. F1DB snapshot through 2026-12-06, derived data CC BY 4.0.

## Race Control 3.9 — responsive interface and race strategy

- Reusable responsive stylesheet `design.css` keeps all current Telegram controls, while providing a wide desktop dashboard and sticky sidebar at 1040 CSS pixels or more. Calendar, Paddock and atlas use multi-column layouts on tablets and desktop; mobile keeps the familiar bottom navigation, safe-area insets and touch controls. The next-race and race-detail views use independent main/secondary columns on desktop. No alternate website or app store publication: this is the same existing GitHub Pages Mini App.
- Browser automatic theme follows the OS; Telegram automatic theme continues to follow Telegram. Keyboard navigation supports arrow keys / Home / End on the main tablist, with a skip-to-content link. Existing user settings, account sync, archive cache, notifications and spoilers stay intact.
- Replay shows changes from the previous **recorded consecutive lap** and published pit-stop markers; missing previous laps display unknown. Pit-stop strategy includes filtering, sorting, recorded-duration statistics and intervals between known stops. Gaps in stop numbering are not filled. No inferred tyre compounds, tyre wear, wheel-change times or actual overtake counts.
- Static shell cache updates to 3.9 and includes the new stylesheet; saved season data are kept in the existing separate archive cache. External links, fresh timing, profiles and synchronization still require network access. Desktop (1440), tablet (800), narrow phone (320), theme, keyboard, replay strategy and offline stylesheet regression checks are in `tests/test_app.py`.
- The release uses the existing GitHub Pages and Cloudflare deployment and needs no new paid service.

## Race Control 4.0 — Paddock profiles

Driver, team and chassis headers share a season badge and responsive actions. The wins/starts bar uses the selected F1DB season and is omitted for invalid or missing counts and zero starts. Chassis pages show the constructor's season figures only. There are no new image providers or data requests.

The circuit renderer adds directional contrast without modifying coordinates. On devices reporting at most two logical processors or at most 2 GB device memory, it caps canvas DPR at 1.25 and skips per-segment asphalt gradients. Shell cache 4.0 retains the separate archive cache. No Worker update is needed.

## Race Control 4.1 — 2027 dates and Telegram navigation

When Jolpica returns an empty schedule or cannot be reached without a cached schedule, the 2027 calendar lists the remaining venue-local dates from the [FIA event table](https://www.fia.com/media-center/media_accreditation) and links to the [calendar announcement](https://www.fia.com/news/2027-fia-formula-one-world-championship-calendar-announced). Checked 1 January 2027. Recheck the 24 dates against FIA amendments before updating the bulletin. These dates never create race IDs, session times, results, reminders or exports. Portugal and Türkiye link to the existing historical atlas only.

The Telegram Back button closes a fullscreen viewer before its parent detail, profile or atlas. Supported WebViews can share an on-device ICS file through Web Share. Other clients retain the browser download. No new permissions, backend deployments or external calendar services. Driver profiles now include podiums per start. Constructors can have multiple podiums per race, so this ratio is omitted there.

## Race Control 4.2 — schedule source transitions

For the 2027 season the home, calendar and refreshed detail views use one annual Jolpica snapshot, the same endpoint as the existing reminder worker. Only explicit, valid UTC times enter the countdown or ICS. Missing times stay unknown. A fresh empty list clears the timed schedule. Transport failures can show a labelled cached copy, with exports disabled until refresh. The app and worker have independent refresh cycles. Neither imported files nor previously delivered notifications can be recalled.

Partial schedules list additional FIA dates separately. Venue aliases identify returning circuits independent of round numbering. Conflicting duplicate rounds or circuits are excluded. The static bulletin is not a source for alerts, corrected results or 2027 geometry. The calendar UID for new 2027 exports follows the circuit and session across round changes. Check previous imports manually, especially older round-based files. Telegram favourites remain round-based and can require reselection after a round change.

The schedule tests exercise synthetic responses locally, compare valid UTC session starts to the worker's pure functions and never dispatch Telegram notifications.

## Race Control 4.3 — favourites and reminder review

A local companion map (racecontrol_v2_event_bindings_v1) identifies a 2027 race by season, canonical venue and normalized event name. A second event at the same venue must have a distinct name. Indistinguishable duplicates are excluded. A missing event or changed name is held for review. Only explicit cancellation markers are treated as cancellations. Legacy keys stay in place. A pre-upgrade cached schedule can supply the original identity, otherwise confirmation is required. Cloud profiles continue to carry round keys only.

The optional update button validates all destinations before rekeying. It stores the previous local keys and companion map in racecontrol_v2_event_rollback_v1. To roll back immediately, pause profile sync and restore the snapshot's keys and bindings to racecontrol_v2_favorites and racecontrol_v2_event_bindings_v1 respectively, then reload. Check for later edits before restoring. Older releases ignore both companion records.

The live worker still filters by round. Review and explicitly save reminder changes after a move. Unresolved or stale selections block saving a favourites-only filter. No subscription is written during migration. Event references are sent only if the reminder endpoint advertises eventFilters=1. No Worker deployment is part of this release.
