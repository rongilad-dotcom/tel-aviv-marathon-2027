# Tel Aviv Marathon 2027 training plan

The public 12-week plan is hosted on GitHub Pages from `main` at the repository root.

- `index.html` contains the page markup and training guide.
- `assets/site.css` contains the responsive layout and themes.
- `assets/training-plan.js` contains the schedule, pace profiles, and course elevation data.
- `assets/coach-plan.json` holds dated workout changes from the daily 11:00 AI review; `assets/coach-plan.js` validates them.
- `assets/app.js` renders the plan and charts and handles page interactions.

Open [the weekly plan](https://rongilad-dotcom.github.io/tel-aviv-marathon-2027/#plan) directly in Safari or any browser. No Scriptable install or key is required to view it. On iPhone, use Safari's **Share → Add to Home Screen** to open it full screen from its own TLV 2:45 icon.

### Reading the plan

The page is ordered **01 Training plan → 02 Course → 03 Running guide**. The current week opens first. Each workout separates its date, distance and suggested start time from its instructions and pace targets; mobile cards show the same content at full width. Numeric intervals and pace ranges retain left-to-right order inside the Hebrew layout.

Use the week selector or Previous/Next buttons to navigate. The toolbar can return to the current week, show every workout, show just the weekly summaries, or print the full plan. The expandable guidance below the schedule explains the training rules and cloud updates. Each week shows original, recorded and projected kilometres. Future weeks use the scheduled workouts; completed weeks show no forecast. The volume chart shows the original plan.

### Actual training

From the first plan day (6 December 2026), each completed day shows what Garmin recorded: distance, time and average pace (and the number of runs for doubles), compared with that day's effective workout. Its display tolerance (10% or 0.5 km) is not a mileage allowance. All cumulative comparisons, differences and progress markers use the original plan for the same dates. Weekly progress uses the full original week. The forecast adds actual kilometres to remaining scheduled workouts. Today's planned run is replaced by the day's actual total on sync (10:15 or 20:00). Missed past runs never count towards the forecast. If data through yesterday is unavailable, the current week's forecast is withheld.

When changing frontend assets, keep the version query in `index.html` and the module imports in `assets/app.js` aligned so returning Home Screen visitors receive compatible HTML, CSS and JavaScript.

Sunday and Wednesday Pilates sessions have a separate attendance status and weekly tally. The refresh matches the activity's Garmin **local calendar date**, not the planned 09:00 start: it accepts the Pilates sport type or an explicitly Pilates-labelled general fitness activity in English or Hebrew. A generic activity at the right time is not proof of Pilates. No record means “not recorded”, not proof of absence. An overdue sync or a legacy snapshot without Pilates coverage is not treated as a missed class. Each refresh checks the whole plan to date, so late uploads are picked up. Pilates never contributes running distance, time, count or load.

### Daily Garmin refresh

In the repository's **Settings → Secrets and variables → Actions**, add the repository secret `GARMIN_API_KEY`. Do not use Deploy keys, a repository variable, or a file. Under **Actions → Refresh training plan**, use **Run workflow** for an immediate refresh. Scheduled runs are requested for 10:15 and 20:00 Israel time (08:15 and 18:00 UTC during this training block); GitHub may start them late. Pushing a change to the refresh script, the plan data or the workflow also runs a refresh.

`scripts/refresh.mjs` reads activities from the first plan day (or the previous 14 days, if earlier) through the moment of the refresh. It compares the previous seven completed days of running with the baseline and applies the existing reduction-only rules to the coming week; race week is protected, and prescriptions already shown for past days are kept so the site compares each day with the plan that applied then. The **only** published output (`assets/plan-update.json`) is:

- `asOf` and `updatedAt`: the refresh date and time.
- `days`: revised workout distances keyed by planned date.
- `actual`: per-day running totals since the plan started — `km`, `sec` (timer time) and `runs`.
- `pilates`: distinct planned class dates with a matching recorded activity, and nothing else. An empty list means the refresh found none; a missing field means no attendance data is available.

The repository is public, so these daily totals and Pilates attendance are public. The refresh does not write private activity details or credentials to the repository, artifacts, or logs. This does not edit workouts on the watch.

The browser reads the latest public JSON directly from GitHub, since commits made with `GITHUB_TOKEN` don't trigger a branch-based Pages rebuild. Temporary Garmin failures (timeouts, dropped connections, rate limits and HTTP 5xx errors such as 504) are retried twice, after 15 and 45 seconds, within a six-minute limit for all Garmin requests; key, redirect and other permanent errors fail at once. If a refresh still fails, the previous publication stays in place; a stale date is labeled on the site. If GitHub's data file cannot be loaded, the page shows the baseline with a warning.

### Daily AI review

**Prepare encrypted review** runs separately on trusted `main` after a successful morning or manually dispatched refresh, on changes to its own collector/workflow, or by manual dispatch, through race day. It has read-only repository permissions. Only the collection step uses the existing `GARMIN_API_KEY`, solely with Garmin. `scripts/review.py` selects bounded numeric running and recovery data, class dates and fixed status codes, not routes, names, IDs or credentials. It encrypts the padded report in memory with a PyNaCl sealed box. Only the recipient **public** key belongs here.

The only upload is `review.sealed` in a one-day Actions artifact. **Anyone signed in with read access can download and keep the ciphertext.** No reports in Pages, Git history or logs. The local reader checks the workflow, run, archive digest and freshness, then decrypts with a Windows-user-protected private key. Sealed boxes alone do not authenticate a sender. If the report is missing, invalid, stale or incomplete, verify the affected data directly in Connect. The public refresh is independent of this workflow.

At 11:00 Israel time, after the morning refresh, a Lumi job reviews load, recovery and current fitness. When it changes upcoming workouts, it updates the same dates in the Garmin calendar and publishes them in `assets/coach-plan.json`:

```json
{"updatedAt":"2026-12-20T18:10:00Z","changes":{"2026-12-22":{"decidedOn":"2026-12-20","reason":"recovery","km":14,"kind":"easy","text":"ריצה קלה 14 ק״מ"}}}
```

- `reason` is one of `load`, `recovery` or `fitness`, shown as a general label. The detailed reasoning, HRV, sleep, readiness and other health indicators are never published.
- `kind` is `easy`, `recovery`, `long`, `quality` or `rest`. `profile` must be a key of `paceProfiles` (required for `quality`). Optional `splits` are `[km, "easy"|"steady"|"marathon"]` pairs that add up to `km`; steady splits need the `finishSteady` profile, and marathon splits a profile with marathon-effort paces (`marathon`, `longMarathon`, `rehearsal`, `longChosen` or `chosen`).
- Race day can't change. No week may exceed 150 km. Text is plain, at most 400 characters.
- Entries for today and earlier are history and can't be edited or removed; every new or changed entry carries today's `decidedOn`.

A published AI change takes precedence over the automatic reduction for its date. The review compares the weekly projection with the original Sunday–Saturday plan only. The optional easy-run allowance is capped at the lesser of 110% of the original week and 150 km; recovery, quality, long runs, down weeks and taper are protected. This is distinct from the rolling cloud check: excess is measured against the original seven days, and a shortfall below 80% only triggers a cut if also below 80% of the prescribed mileage. The refresh does not reduce AI-set days again. The site marks changed workouts “עודכן בסקירת AI” with the decision date, reason and original workout. If the file is invalid, the site shows the plan without AI changes and a warning, and the refresh ignores it.

Before committing a change, run `node scripts/check-coach-plan.mjs` (validates the file and lists the dates changed since `HEAD`) and `node --test scripts`. Pushing `coach-plan.json` triggers a refresh.
