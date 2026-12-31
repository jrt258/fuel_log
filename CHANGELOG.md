# FuelLog changelog

## Phase 8 — Logging refinements (pending owner review/merge)

- Quick-adds and undo no longer rebuild the visible recent/favorite strips, so repeated taps keep targeting the displayed food and horizontal scroll position. Recency still updates in storage and is reflected on re-entry, date changes or template operations.
- A historical date banner next to the primary action shows the destination and Back to today; forms show their selected date and an in-progress draft remains on its original day across midnight. Adjust serving places the quantity control first after the name while normal new/edit field order remains intact.
- Typing a new food shows up to five locally stored favorites/recent matches, with prefix matches prioritized, duplicates removed and source/nutrients visible. Selecting a suggestion populates the editable serving form; it does not log automatically. Entered nutrition/serving values require confirmation before replacement.
- On a favorite, Adjust → Edit saved favorite opens a definition-only form. Save favorite preserves the favorite position and food history, recents and existing food undo; explicit zero and unknowns are retained. Duplicate/stale edits and failed writes are rejected without discarding the draft. Previously logged recent templates may still appear independently.
- Weight history now has Edit and confirmed Remove actions, full dates and a Show more option. Editing locks the original date and updates only that measurement, including duplicate legacy days; corrected dates can be removed and re-logged. New logging over a single measurement requires confirmation; multiple existing same-day measurements must be corrected individually. Weight history, latest summary and charts refresh on successful changes. Backups/restore use the existing storage format and clear pending correction drafts on successful restore.

### Verification

Run `node --test tests/*.test.cjs`: 71 passed, 0 failed (58 baseline plus 13 new tests). Cases cover rapid quick-add, deferred recency and undo, selected and midnight draft dates, local suggestions and overwrite cancellation, isolated favorite editing including stale/duplicate/write failures, individual weight edits/deletions and chart updates, stale/cancel/write failures, older history, confirmed replacement and restore of active correction drafts. Static markup parser reported no errors; IDs, label and aria-controls references, normal form order and three chart canvases checked; `git diff --check` passed. Chromium and WebKit browser executables are missing. No visual browser or physical iPhone checks performed.

Manual review: on iPhone, try repeated quick-adds from a scrolled strip, navigate to another date and back, add/undo, enter a local suggestion, adjust a fractional serving, edit a favorite without logging, and correct/remove weights (including older measurements). Check historical destination, the keyboard and both color modes. Keep current backup and existing local data. Phase 9 requires a separate authorization after merge.

## Phase 7 — Mobile UI polish (merged, PR #8)

- Recent and favorite cards use equal-height two-line name/nutrition slots and a common 44px right action column, with the enlarged plus centered over the star, and no stretched blank region below the Adjust/star row. Cards are 172px wide; overflowing names are clamped while the full name remains available to assistive technology and in Adjust.
- `touch-action: manipulation` suppresses double-tap zoom on supporting browsers without disabling pinch zoom or scrolling. Existing 16px inputs and viewport are retained. Log New Food replaces the collapsed action label.
- More actions now opens a compact row below the entry, with a stationary three-dot button; opening another row closes the preceding one and Escape closes the active menu. The Undo notice uses an explicit Close button, tighter padding and a visually distinct Undo action. Macro text is calories first in kcal, then grams of protein.
- Daily summaries select historical goals by the active calendar date via the existing goal history. Known targets use the same concise label as today and drive progress and target differences. No target recorded appears before history starts; an explicitly unset goal remains No target set. Legacy current targets still appear today until goal history begins. No storage schema, food records, chart aggregation or migration changes.

### Verification

Run `node --test tests/*.test.cjs`: 58 passed, 0 failed (53 baseline plus five new tests; expected date and unit assertions updated). The new cases check effective goals across dates, unknown and unset targets, legacy goals, mutually exclusive action rows, safe card rendering, new labels and dismissal. Static markup parse, IDs, label references, viewport and three chart canvases verified; `git diff --check` passed. Chromium and WebKit executables are missing, so no browser rendering or physical iPhone verification was performed.

Manual review: test short, two-line and long food names with multiple recent/favorite cards at narrow iPhone widths in both color schemes; confirm the action column aligns, the strip scrolls, double-tap does not zoom while pinch still works, the menu does not move, Close and Undo work, and old/current date summaries use the right goals. Do not clear local data. Phase 8 remains out of scope until this PR is merged and further work is authorized.

## Phase 6 — iOS polish and data portability (merged, PR #7)

- Added a relative-scope standalone web app manifest, original 180px Apple touch icon and 192/512px PNG manifest icons. Improved safe-area spacing on both sides, native input color scheme, 44px controls, reduced motion and a visual-viewport-aware keyboard mode that temporarily hides fixed navigation/undo while the touch keyboard is open.
- Added Data & backup under Goals: versioned JSON download of every known FuelLog record (food dates, weight, goals and goal history, recents and favorites), plus separately downloadable food and weight CSVs. CSV headers include dates and units; numeric zero is preserved, unknown nutrients are blank, and user text is quoted and protected against spreadsheet formula injection.
- Restore requires a validated v1 backup, shows counts, requires explicit replacement confirmation, and refreshes all in-memory views on success. It replaces known FuelLog records only, leaving unrelated localStorage keys alone. A recovery journal stores exact prior raw records before any changes, handles interrupted or failed writes, and prevents normal reads/writes if recovery is pending. A restore may be refused if storage cannot reserve recovery space; reload when storage is available without clearing site data. Close other FuelLog tabs before restoring and download a current backup first.
- All processing is local; nothing is uploaded. Existing logs are not rewritten on upgrade or backup. Home-screen help notes that Safari and installed web app storage may differ; backup and restore if necessary. No service worker was added, so offline startup is not guaranteed.

### Verification

Run `node --test tests/*.test.cjs`: 53 passed, 0 failed (42 previous and 11 new). New tests include backup round-trip, malformed and foreign files, recovery-space quota failure, exact rollback after mid-restore failure, pending recovery, corrupt journal protection, CSV encoding, confirmation cancellation, UI refresh and startup recovery. Static markup nesting, unique IDs, input labels, three chart canvases, manifest links, and actual PNG dimensions (180/192/512) checked; `git diff --check` passed. App tests use DOM/storage/Chart.js doubles. Chromium could not launch; actual iPhone home-screen install, keyboard, light/dark rendering, charts and file downloads remain manual checks.

Manual final review: from the existing Safari app, download a JSON backup before changing anything. Confirm prior records, export both CSVs, open the backup preview (cancel initially), and verify on a disposable/test dataset or separate browser context that confirmed restore restores the expected dates, goals, recents/favorites and weight, including after reload. Check the home-screen installation, light/dark mode, keyboard and every chart range. Do not clear site data. If home-screen storage is separate, use the exported backup to transfer records. Review and merge the last PR only when ready.


## Phase 5 — Trends and visualizations (merged, PR #6)

- Replaced the overlapping old chart screens with one Trends page containing separate calorie (blue), protein (green), and weight (amber) cards, one 7D/1M/3M/6M/1Y selector, previous/next period controls and Back to latest. Period navigation uses contiguous covered dates and reverses exact anchors; changing range returns to latest.
- Calories/protein use zero-based daily bars for 7D, weekly daily averages for 1M/3M, and monthly daily averages for 6M/1Y. Show the known-day mean and coverage; zero is explicitly marked with a baseline dot, unknown/unlogged values are blank, and current-day buckets have a lighter bar and asterisk. Dashed recorded targets appear only where applicable.
- Weight uses original measurements as dots and the calculated seven-day rolling average on short ranges; weekly/monthly means on longer ranges. All weight trend segments are straight, no smoothing or gap bridging. Weight is not artificially zero-based.
- Tap the plot or open the keyboard-accessible View data list for date ranges, metric-specific values/coverage, partial-period and goal details; daily intake can open the corresponding Today log. Show helpful empty/data-unavailable states, and the list remains accessible if Chart.js is unavailable.
- Keep weight logging and history in a dedicated expandable section with a Log weight shortcut. Retain Today, Goals, existing food/weight/history records, palette and local-only storage. No swipe gestures added; visible controls are sufficient.

### Verification

Run `node --test tests/*.test.cjs`: 42 passed, including adapted integration assertions and seven new tests for all five ranges, contiguous navigation, chart datasets and zero/gap semantics, recorded weights/rolling averages, goal references, tap drill-down/daily-log navigation, fallback and dark-mode configurations. Static markup nesting, unique IDs, label targets and all three chart canvases checked; `git diff --check` passed. Automated app checks use test doubles. Chromium could not launch (missing binary), so actual Chart.js drawing, representative iPhone-width rendering and real iPhone touch remain unverified.

Manual review: use the Trends page at each range and switch periods; inspect zeros, missing days and today's bucket; tap a daily bar and return to its food log; open View data, log weight, and review weight history and Goals in both light/dark modes. Do not clear local storage. Phase 6 began after merge and owner authorization.

## Phase 4 — Chart aggregation and accuracy (merged, PR #5)

- Built and tested `FuelData.buildTrendData` and the app adapter `getTrendData(range, end)` for 7D, 1M, 3M, 6M and 1Y, with daily, weekly (Monday–Sunday) and calendar-month buckets. Ranges include the selected end day; longer ranges subtract calendar months from the exclusive next day, clamping month ends. Partial buckets carry natural and actual dates, eligible days and current-day flags.
- Calories and protein are independently averaged across days with known totals for that metric. Missing days, unknown nutrients and unreadable records are tracked separately; explicit zeros count. Today is included where values are known but is flagged as potentially incomplete. Means remain unrounded until display.
- Short weight ranges expose actual weigh-ins and seven-calendar-day rolling averages, including prior measurements outside the selected range. Longer ranges use means of actual measurements and expose measurement counts and measured-day coverage. Missing measurements are not imputed.
- Goal history is stored alongside current goals in the existing local record, atomically on explicit save. The latest save on a given local date takes effect for that date; unchanged saves do not duplicate history, and an earlier device date cannot rewrite later history. No historical goals are backfilled. A bucket reference is provided only when one positive target is known throughout its dates.
- Current chart screens remain functional, with historical target lines limited to recorded dates and today labeled as potentially incomplete on intake charts. The tested aggregation API is ready for the Phase 5 chart redesign; it is not yet used for the existing chart ranges. Existing food, weight and favorites remain unchanged.

### Verification

Run `node --test tests/*.test.cjs`: 35 tests passed, including 12 new tests covering ranges, partial periods, DST/time zones, missing nutrients, zero, coverage, weighted daily averages, weight rolling/period means, goal history, atomic goal saves and unreadable storage. Static markup nesting, unique IDs and input labels checked; `git diff --check` passed. App tests use test doubles. Browser rendering and iPhone behavior are not verified (Chromium binary unavailable).

Manual review: verify old logs, weight and goals are still present; save your existing goals to begin history when desired, visit Trends and check the current-day label and target references. No need to clear storage. Phase 5 began after merge and owner authorization.

## Phase 3 — Food logging experience (merged, PR #4)

- Added visible scrollable favorites and recents, one-tap logging of one serving, and a separate Adjust action. Favorites are stored in a new localStorage key; they do not change historical entries.
- Added fractional servings (0.01–99), explicit per-serving inputs and total preview. New records store per-serving nutrition alongside their logged totals; legacy per-serving amounts are derived from existing rounded totals when needed.
- Tap an entry to edit its name, nutrition or serving amount in place on its original date. The row menu also offers Repeat today, Favorite and Remove. Repeating a past entry copies its exact saved totals, including unknown values.
- Undo the most recent successful food add, edit or removal during the current page session, even after navigating to another day. Undo does not reverse changes to the separate favorites/recents lists. Failed storage writes leave the draft or undo available and show feedback.
- Preserved existing date keys, weight and goal functions, chart design and local-only storage. Moving a food between calendar days is not included.

### Verification

Run `node --test tests/*.test.cjs`: 23 tests passed, including six additional tests for fractional servings, snapshots, quick-add, favorites, editing, repeat, undo and failed writes. Checked static markup nesting, unique IDs and input labels; `git diff --check` passed. App tests use test doubles, not a browser. The available Chromium executable could not launch; actual iPhone rendering, touch and keyboard remain manual checks.

Manual review: favorite a disposable food, quick-add it, undo, adjust to half a serving, save, edit and undo; repeat a historical entry to Today; remove and undo. Verify existing history, favorites after refresh, light/dark mode, keyboard and charts. Do not clear browser data. Phase 4 began after merge and owner approval.

## Phase 2 — Today screen and navigation (merged, PR #3)

- Reorganized Today around calorie and protein cards, optional targets, neutral remaining/above-target values and progress bars for known totals. Historical dates explicitly use current targets; unknown values do not imply a confirmed difference.
- Added previous/next date buttons, native calendar and Back to today; totals, log, selected date and entry destination stay in sync. Future dates are blocked.
- Added a prominent Log food button that opens the existing form; it closes after a successful save and preserves the draft on hide or failed save. Recent foods and quantity controls still work as before.
- Moved existing intake, overview and weight charts into Trends with Intake and Weight views; weight logging/history and latest weight are accessible there. Goals is dedicated to target editing. No chart aggregation or redesign yet.
- Improved touch targets, text sizing, labels, contrast and spacing while retaining the existing palette, localStorage schema and vanilla JavaScript.

### Verification

Run `node --test tests/*.test.cjs`. All 17 tests passed, including 12 previous tests and five new app-flow checks. Checked markup IDs, document nesting, input label targets and chart placement. Browser rendering, dynamic viewport behavior, and actual iPhone Safari are not verified (Chromium executable lacks its underlying binary). Automated app logic tests use test doubles.

Manual review after merge: open Today; navigate to yesterday, open the date picker, return to today, add/remove a disposable entry; visit Trends > Intake and Weight and verify the existing charts and weight history; change a goal and confirm Today updates; verify light/dark mode and the iPhone keyboard. Do not clear browser data. Phase 3 began after merge and owner approval.

## Phase 1 — Data integrity and reliability (merged, PR #2)

- Standardized local calendar dates and chart date ranges; refresh the active default day when the app resumes or crosses midnight, without changing deliberately selected historical days.
- Validate food, weight, goals and dates; allow one unknown nutrient (blank) while preserving explicit zero. Unknown nutrient totals are marked incomplete and charted as missing, not zero. Existing numeric zeros retain their original numeric values; legacy unknowns cannot be reconstructed.
- Give legacy food rows deterministic IDs on read and persist IDs when a day is modified; use stable IDs for deletions. Preserve existing storage keys and historical values.
- Escape food and recent-food text. Show storage failures and avoid overwriting unreadable records; keep failed entry input and do not show a success message when writes fail.
- Keep layout, navigation, current Chart.js visualizations and existing functionality. Separate chart-data helper functions for focused testing. Full chart redesign and aggregation are deferred to Phases 4–5.

### Verification

Run from the repository root with Node.js: `node --test tests/*.test.cjs`.

12 automated checks passed, including local dates across multiple time zones, calendar boundaries, validation, legacy compatibility, explicit zero/missing data, escaping, storage failures, food add/repeat/delete, goal and weight persistence, and midnight refresh. App-level tests use minimal DOM and Chart.js test doubles, not a real browser. A Chromium launch was attempted but the installed executable was missing its browser binary; mobile rendering, real Chart.js rendering and actual iPhone Safari/home-screen testing remain unverified.

Manual review: on the installed app, verify old logs and goals, log a food with zero protein, log a food with one unknown nutrient, switch dates, remove a test entry, refresh, and verify weight/goal saves. Use disposable test entries; do not clear browser data. Phase 1 has been merged; verification on the actual iPhone remains a manual check.
