# FuelLog development roadmap

## Purpose

FuelLog is a lightweight, local-first calorie and protein tracker designed primarily for everyday use on an iPhone, including as a home-screen web app. Make logging familiar foods fast, make corrections easy, and make trends accurate and readable without increasing cognitive load. Weight tracking remains supported.

This roadmap records the agreed six-branch plan and the follow-up polish work. Each phase starts from the latest merged main branch, produces a separately reviewable pull request, and leaves the app functional. No phase is complete until its pull request is merged by the owner.

## Progress and checkpoints

| Phase | Branch | Status | Pull request |
|---|---|---|---|
| 1 | `fix/data-integrity` | Merged | [PR #2](https://github.com/jrt258/fuel_log/pull/2) |
| 2 | `feature/today-screen` | Merged | [PR #3](https://github.com/jrt258/fuel_log/pull/3) |
| 3 | `feature/food-logging` | Merged | [PR #4](https://github.com/jrt258/fuel_log/pull/4) |
| 4 | `feature/chart-data` | Merged | [PR #5](https://github.com/jrt258/fuel_log/pull/5) |
| 5 | `feature/trends-screen` | Merged | [PR #6](https://github.com/jrt258/fuel_log/pull/6) |
| 6 | `feature/ios-polish` | Merged | [PR #7](https://github.com/jrt258/fuel_log/pull/7) |
| 7 | `fix/mobile-polish` | Merged | [PR #8](https://github.com/jrt258/fuel_log/pull/8) |
| 8 | `feature/logging-refinements` | Implemented; awaiting owner review/merge | [PR #9](https://github.com/jrt258/fuel_log/pull/9) |
| 9 | `feature/offline-reliability` | Planned; not started | — |

**Next checkpoint:** Review and merge Phase 8, then authorize Phase 9 separately. The original six phases and follow-up mobile polish are merged. Final manual iPhone checks remain necessary.

Phase 1 verification: 12 automated Node tests passed (pure data functions and inline app logic with DOM/storage/Chart.js test doubles). Real browser and iPhone checks remain pending; the local Chromium executable could not launch. Existing legacy records are read without rewriting; stable IDs are persisted when a day is successfully modified. Legacy numeric zeros remain intact because their original intent cannot be recovered.

Phase 2 verification: 17 automated Node tests passed (including the 12 Phase 1 cases and five new tests of date navigation, dashboard targets, form behavior and tab routing). Markup structure, IDs, labels and chart placement were checked. Actual browser rendering and iPhone behavior remain unverified: the local Chromium binary could not launch.

Phase 3 verification: 23 automated Node tests passed (17 existing checks and six new tests, including fractional portions, favorites, snapshots, editing, repeating, undo and storage failures). Static markup nesting, IDs and labels checked. The latest food action can be undone within the current page session; edits stay on the original date and Repeat today copies the recorded totals exactly. Browser rendering and real iPhone interaction remain unverified.

Phase 4 verification: 35 automated Node tests passed (23 existing plus 12 new). The reusable chart-data API uses trailing calendar ranges, Monday–Sunday weeks and calendar months, clipped to the selected dates. Today is included where a nutrient is known and flagged as potentially incomplete. Metric-specific daily means exclude days with unknown values and distinguish unlogged/unreadable days; weight means use recorded measurements. Goal history begins with an explicit save, with the latest save on a local day effective for that day. No earlier goals inferred. Phase 5 will connect the tested aggregation API to the new chart layout; existing charts remain in place, with corrected historical target references and a current-day label. Browser/iPhone rendering remains unverified.

Phase 5 verification: 42 automated Node tests passed (35 prior checks, including adapted chart integration assertions, plus seven new tests). Trends now renders three independent charts from the tested data API, shares one calendar-range selector, supports exact reverse period navigation, shows average/coverage and current-day uncertainty, and provides chart taps plus accessible View data details. Short weight ranges show measured dots and straight rolling averages; longer ranges show measured-period means with gaps. Selecting a different range returns to the latest period; chart taps or list rows show exact covered dates and daily intake links. Weight log/history remain accessible. Static markup, IDs, labels and three chart canvases verified; actual Chart.js rendering and iPhone interaction remain unverified because Chromium could not launch.

Phase 6 verification: 53 automated Node tests passed (42 existing plus 11 new). Manifest and original PNG app icons (180/192/512) verified; safe-area, touch sizing, native input colors and keyboard-aware fixed controls updated. Versioned JSON backup/restore and food/weight CSV exports are local-only. Restore validates before confirmation, replaces only known FuelLog records, journals exact originals before changing data, rolls back if writes fail and blocks normal app access if recovery remains pending. Extra free storage is required for the journal; close other FuelLog tabs first. CSV uses explicit units, preserves unknowns as blanks and neutralizes formula-like text. Static markup and references verified. Browser/iPhone rendering, actual downloads, install flow and keyboard behavior remain unverified (Chromium missing). No service worker or guaranteed offline startup; Safari and home-screen storage may differ.

## Phase 1 — Data integrity and reliability

Branch: `fix/data-integrity`

- Standardize calendar-date handling across the log, weight entries and charts. Use consistent device-local dates for new entries and date navigation; preserve existing stored date keys, including during travel and daylight-saving changes. Refresh today when the app resumes across midnight.
- Distinguish absent data from explicitly entered zero; validate finite, appropriate nonnegative food values, valid quantities, dates, weight and goals. Do not silently interpret unknown macros as confirmed zero.
- Safely render user-entered text, including food names, without injecting HTML.
- Add stable food-entry identifiers with a backward-compatible migration.
- Surface storage read/write failures; do not report a failed write as saved. Preserve existing food logs, weight history, goals and recents.
- Add targeted automated tests for dates, validation, storage and compatibility. Keep the current visual layout and workflows essentially unchanged.

**Acceptance:** Legacy data remains accessible and unchanged in meaning, valid entries persist, invalid values receive actionable feedback, local-date behavior is consistent, and existing features still work.

**Out of scope:** Dashboard redesign, new chart views and new logging features.

## Phase 2 — Today screen and navigation

Branch: `feature/today-screen`

- Put calories and protein first, with readable totals, user-configured targets, progress bars and neutral remaining/target-difference text.
- Clearly label the active log date. Provide previous/next-day controls, calendar access and an easy return to today.
- Make the food log immediately accessible, ahead of historical charts, and give logging food a prominent thumb-friendly action.
- Introduce Today, Trends and Goals navigation; keep existing weight logging, history and charts reachable until their full replacements are ready.
- Maintain existing restrained visual identity, responsive layout and dark mode.

**Acceptance:** Users can see their selected day's totals and log, navigate dates and add food without unnecessary scrolling. All previous functionality remains accessible and the displayed date matches the active log.

## Phase 3 — Food logging experience

Branch: `feature/food-logging`

- Use a compact new-food entry form or sheet; avoid forcing repeated date entry.
- Expose recent foods and favorites as visible, easy-to-tap choices; support quick repeat with one tap and an undo action.
- Allow portion adjustment before logging, fractional servings, clearly labeled per-serving values and a calculated total preview.
- Edit logged entries (name, nutrients, quantity and date as appropriate) without deleting and recreating them; support deletion with undo.
- Allow repeat from past entries without modifying their historical nutrition values. Keep favorite definitions separate from logged snapshots.
- Improve keyboard behavior, accessible touch targets and confirmation feedback.

**Acceptance:** Familiar foods can be logged in one tap, different portions can be entered clearly, edits and undo update both displayed totals and saved records correctly, and prior data remains readable.

**Out of scope:** Barcode scanning, AI estimation and external nutrition databases.

## Phase 4 — Chart aggregation and accuracy

Branch: `feature/chart-data`

Build and test reusable chart data functions independently of the new visual presentation.

| Selected range | Intake granularity | Weight granularity |
|---|---|---|
| 7 days | Daily totals | Individual weigh-ins / rolling average |
| 1 month | Weekly daily averages | Individual weigh-ins / rolling average |
| 3 months | Weekly daily averages | Weekly mean weight |
| 6 months | Monthly daily averages | Monthly mean weight |
| 1 year | Monthly daily averages | Monthly mean weight |

- Use calendar-day keys and clearly bounded periods. Partial leading/trailing weeks or months must be represented truthfully; use consistent period definitions.
- Compute aggregated calorie and protein values as average daily intake over logged days, not accumulated period totals and not averages that silently count missing days as zero.
- Report logged days and eligible elapsed days for each period. A day with entries is a logged day, not necessarily a complete day. Distinguish explicit zero from missing or unknown values; do not infer completion from legacy records.
- Identify the current day as potentially incomplete; disclose its treatment in summaries and mark it in the charts. Avoid implying complete future days in partial periods.
- Calculate seven-day rolling weight averages from recorded measurements in the preceding seven calendar days (including the applicable day); show measurement coverage and no estimate when no measurement exists. For long ranges, use the mean of recorded weights within each bucket.
- Record goal history prospectively with effective dates; do not fabricate historical targets. If applicable, use the period's known effective targets with explicit labeling or omit a historical reference when uncertain.
- Test missing data, zero values, partial periods, month/year boundaries, leap years, daylight saving, goal changes, rounding and selected-range behavior.

**Acceptance:** Deterministic tests verify aggregation results, the actual covered dates and sample counts; missing entries are never fabricated. Existing chart screens remain functional until Phase 5.

## Phase 5 — Trends and visualizations

Branch: `feature/trends-screen`

- Consolidate historical charts into a dedicated Trends screen with one shared 7D / 1M / 3M / 6M / 1Y selector and previous/next period navigation.
- Retain Chart.js and existing metric colors (blue calories, green protein, amber weight). Use separate charts with one y-axis each, legible units and labels, and dark-mode support.
- Calories and protein: zero-based bars, daily values at 7D and weekly/monthly daily averages at longer ranges; dashed goal references only where meaningful. Show average and coverage.
- Weight: original weigh-ins as dots with a clearly labeled seven-day rolling average using straight segments for short ranges; weekly/monthly averages for long ranges. Do not use decorative interpolation. Show neutral weight changes, if useful, with defined comparison periods.
- Mark current potentially incomplete data and absent observations distinctly; do not draw invented intake through unlogged days. Do not let chart smoothing imply measurements that were never recorded.
- Tap a point or bar to inspect exact date/range, value, coverage and target comparison when available; offer a route to the daily food log from daily data. Chart cards can open detailed views. Horizontal swipe may supplement visible navigation if it does not interfere with scrolling.
- Keep chart labels readable on small screens; avoid dense 365-point displays and unnecessary gestures. Remove obsolete charts only after their replacements and weight logging remain accessible.

**Acceptance:** Each range is usable at iPhone-sized widths, chart values match tested aggregation functions, goal references and gaps are truthful, and the shared selector updates all charts. Check touch behavior, dark mode and regression paths.

## Phase 6 — iOS polish and data portability

Branch: `feature/ios-polish`

- Add a web app manifest and appropriate app icons for home-screen installation.
- Review safe-area spacing, scrolling, keyboard interactions, native control behavior, contrast, empty states and touch targets. Use at least 16px for text inputs where appropriate and aim for 44px interactive targets.
- Provide JSON backup and validated restore of food logs, weight, goals, recent/favorite foods and other persisted settings. Preserve prior data if import fails; confirm before replacing it and test round trips.
- Provide CSV export of food and weight history with explicit units and dates; safely encode user text.
- Verify dark mode and regression paths; test standalone/home-screen behavior on an iPhone when available. Consider offline resilience without promising offline support that has not been tested.

**Acceptance:** The app is usable from an iOS home screen, exports are readable, valid backups restore the correct data, malformed imports fail safely, and the previous phases remain functional.

## Phase 7 — Mobile UI polish (follow-up)

Branch: `fix/mobile-polish`

- Align recent and favorite cards using a shared action column, two-line name and nutrition slots and a flush 44px Adjust/star row; use a larger plus icon. Slightly widen cards to 172px so labels have room while retaining the horizontal strip.
- Use `touch-action: manipulation` to suppress double-tap zoom while preserving panning and pinch zoom; retain 16px inputs and the existing viewport settings.
- Rename the collapsed new-entry action to Log New Food, keep more-actions buttons stationary with a compact, single-open action row beneath each food, and give the persistent Undo notice a clearer Close action.
- Standardize inline macro text to calories first (`kcal`), then grams of protein, preserving explicit zero and unknown values.
- Use saved effective-date goal history for daily summaries, progress and differences; use legacy saved goals today only until history begins. For earlier dates with no snapshot, show No target recorded and omit comparisons. Do not backfill or rewrite records.

**Verification:** 58 automated Node tests passed (53 baseline, two existing tests adapted for deliberate behavior, five additional regression tests). Static markup parse, unique IDs, label links, viewport and three chart canvases verified; `git diff --check` passed. Playwright Chromium and WebKit could not launch (missing executables). Actual iPhone card sizing, horizontal scrolling, double-tap/pinch zoom, menu positioning, light/dark and toast behavior remain manual checks.

**Acceptance:** On iPhone, recent/favorite card action positions are aligned for short and long food names; menu toggle does not move when opening; only one menu is open; Close dismisses the notice; logging and undo continue working. Previously recorded dates use their effective targets, unknown historic targets are not fabricated, and legacy data is unchanged.

## Phase 8 — Logging refinements

Branch: `feature/logging-refinements`

- Quick-adds and undo retain the displayed quick-card order and the existing DOM nodes; persisted recency still updates immediately. Rebuild after a date change, returning from another tab, full reload or a deliberate template operation.
- Move Back to today into the historical-date banner immediately above the logging action. Display the destination in the form and keep an in-progress food or weight draft on its original date across midnight.
- Use an Adjust serving mode with the quantity field immediately after the name, moving the same control in the DOM to preserve logical focus order; the normal new-food layout is unchanged. Show up to five local name matches from favorites/recents when typing in the new-food form, prefer prefixes and favorites, deduplicate exact templates, and confirm before replacing entered nutrients/servings.
- Adjust a favorite → Edit saved favorite to update its name and per-serving nutrients without logging a food or changing earlier entries or recents. Preserve favorite position, unknowns, zero, existing food undo, and draft on failed writes; refuse duplicate or stale edits. Old recent templates, if any, remain independent.
- Weight history displays full dates, Edit and confirmed Remove actions, and Show more for older entries. Edit the value on its original date; remove and re-log to change a date. Confirm replacing a single existing day on a new log; if multiple legacy readings exist on a date, require individual corrections. Redraw history, summaries and charts on success; refuse stale updates and preserve other readings.

**Verification:** 71 automated Node tests passed (58 baseline plus 13 focused regression tests). Static markup parse, unique IDs, label and control references, normal form order and three canvases verified; `git diff --check` passed. Playwright Chromium and WebKit executables are missing; actual browser rendering, iPhone keyboard and touch remain unverified.

**Acceptance:** Rapid taps continue logging the same displayed food, current vs historical destination is clear, adjustment and local autocomplete work without unwanted saves, favorite edits change reusable definitions only, and weight correction/deletion updates history and Trends while protecting other data and drafts. Restore clears all correction state. No format migration, external databases or offline code.

## Phase 9 — Offline reliability (planned)

Branch: `feature/offline-reliability`

- Assess a scoped, versioned offline app shell without exposing personal nutrition data or breaking updates; add representative mobile-browser layout and regression checks where tooling is available.
- Confirm offline update/rollback behavior and scope with the owner before starting.

## Delivery and resumption

1. Read [AGENTS.md](AGENTS.md), this roadmap and the latest repository state.
2. Confirm the previous phase's PR is merged; do not begin the next branch while it is pending.
3. Implement only the next authorized phase on its named branch. Use small meaningful commits and record any remaining work before stopping.
4. Run relevant tests and document actual results, limitations, and any manual iPhone checks still needed.
5. Update the phase's roadmap status/notes within its PR. Create or update CHANGELOG.md during implementation to record completed changes and known limitations; it is not part of the initial two-file documentation PR.
6. Open a pull request against main with scope, test results, data compatibility, known limitations and the next checkpoint. Report its URL to the owner; never merge without explicit authorization.
7. On resumption, verify actual PR and merge status before treating a phase as complete. If interrupted, resume the existing branch/PR rather than starting duplicate work.

Suggested continuation prompt: "Review ROADMAP.md and AGENTS.md in jrt258/fuel_log, check the existing branches and pull requests, and implement the next authorized phase."
