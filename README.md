# Tel Aviv Marathon 2027 training plan

The public 12-week plan is hosted on GitHub Pages from `main` at the repository root.

- `index.html` contains the page markup and training guide.
- `assets/site.css` contains the responsive layout and themes.
- `assets/training-plan.js` contains the schedule, pace profiles, and course elevation data.
- `assets/app.js` renders the plan and charts and handles page interactions.

Open [the weekly plan](https://rongilad-dotcom.github.io/tel-aviv-marathon-2027/#plan) directly in Safari or any browser. No Scriptable install or key is required to view it. On iPhone, use Safari's **Share → Add to Home Screen** to open it full screen from its own TLV 2:45 icon.

### Reading the plan

The page is ordered **01 Training plan → 02 Course → 03 Running guide**. The current week opens first. Each workout separates its date, distance and suggested start time from its instructions and pace targets; mobile cards show the same content at full width. Numeric intervals and pace ranges retain left-to-right order inside the Hebrew layout.

Use the week selector or Previous/Next buttons to navigate. The toolbar can return to the current week, show every workout, show just the weekly summaries, or print the full plan. The expandable guidance below the schedule explains the training rules and cloud updates. Weekly totals reflect published adjustments, while the volume chart explicitly shows the baseline.

When changing frontend assets, keep the version query in `index.html` and the module imports in `assets/app.js` aligned so returning Home Screen visitors receive compatible HTML, CSS and JavaScript.

### Daily Garmin refresh

In the repository's **Settings → Secrets and variables → Actions**, add the repository secret `GARMIN_API_KEY`. Do not use Deploy keys, a repository variable, or a file. Under **Actions → Refresh training plan**, use **Run workflow** for an immediate refresh. Scheduled runs are requested for 20:00 Israel time (18:00 UTC during this training block); GitHub may start them late.

`scripts/refresh.mjs` reads the previous 14 completed days on the runner, compares running volume with the baseline and applies the existing reduction-only rules to the coming week. Race week is protected. The **only** published output (`assets/plan-update.json`) is the refresh date and any revised workout distances keyed by planned date. Neither raw activity history, the reason containing actual mileage, nor credentials are written to the repository, artifacts, or logs. This does not edit workouts on the watch.

The browser reads the latest public JSON directly from GitHub, since commits made with `GITHUB_TOKEN` don't trigger a branch-based Pages rebuild. If a refresh fails, the previous publication stays in place; a stale date is labeled on the site. If GitHub's data file cannot be loaded, the page shows the baseline with a warning.
