# FuelLog changelog

## Phase 1 — Data integrity and reliability (pending owner review/merge)

- Standardized local calendar dates and chart date ranges; refresh the active default day when the app resumes or crosses midnight, without changing deliberately selected historical days.
- Validate food, weight, goals and dates; allow one unknown nutrient (blank) while preserving explicit zero. Unknown nutrient totals are marked incomplete and charted as missing, not zero. Existing numeric zeros retain their original numeric values; legacy unknowns cannot be reconstructed.
- Give legacy food rows deterministic IDs on read and persist IDs when a day is modified; use stable IDs for deletions. Preserve existing storage keys and historical values.
- Escape food and recent-food text. Show storage failures and avoid overwriting unreadable records; keep failed entry input and do not show a success message when writes fail.
- Keep layout, navigation, current Chart.js visualizations and existing functionality. Separate chart-data helper functions for focused testing. Full chart redesign and aggregation are deferred to Phases 4–5.

### Verification

Run from the repository root with Node.js: `node --test tests/*.test.cjs`.

12 automated checks passed, including local dates across multiple time zones, calendar boundaries, validation, legacy compatibility, explicit zero/missing data, escaping, storage failures, food add/repeat/delete, goal and weight persistence, and midnight refresh. App-level tests use minimal DOM and Chart.js test doubles, not a real browser. A Chromium launch was attempted but the installed executable was missing its browser binary; mobile rendering, real Chart.js rendering and actual iPhone Safari/home-screen testing remain unverified.

Manual review: on the installed app, verify old logs and goals, log a food with zero protein, log a food with one unknown nutrient, switch dates, remove a test entry, refresh, and verify weight/goal saves. Use disposable test entries; do not clear browser data. Phase 2 can begin only after owner merges Phase 1 and authorizes the next phase.
