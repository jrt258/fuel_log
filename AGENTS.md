# AGENTS.md — FuelLog development instructions

## Project and workflow

This repository is the source of truth for the Fuel Log Coding project. Read [ROADMAP.md](ROADMAP.md) before implementing changes. The owner wants discrete, reviewable checkpoints so development can resume in a new session without reconstructing prior decisions.

- Check the latest main branch, existing development branches and open/merged pull requests before starting work.
- Work on only one authorized roadmap phase at a time, using its named branch based on the latest merged main. Resume existing work if a branch or PR already exists.
- Keep commits focused. Do not bundle unrelated fixes, redesigns or dependency changes.
- Leave each phase in a working state. Open a PR for the owner's review and stop before beginning the next phase. Never push directly to main or merge a PR without explicit owner authorization.
- Update ROADMAP.md with phase status and verification notes; create/update CHANGELOG.md during implementation. A PR awaiting merge is not a completed phase. Include links, scope, tests actually run, known limitations, and remaining checks in the PR description and handoff.
- If work is interrupted, preserve a coherent checkpoint and record the next concrete step. Do not claim unfinished work or unrun tests are complete.

## Architecture

- The starting implementation is a static, mobile-first web application in index.html using vanilla HTML, CSS and JavaScript, Chart.js, and browser localStorage.
- Keep vanilla JavaScript and Chart.js. Small modules for storage, dates, aggregation and UI are appropriate when justified; do not introduce frameworks, native app rewrites, build systems, backend services, accounts or unnecessary dependencies without owner approval.
- Keep static hosting compatibility, existing functionality and the current light/dark visual palette unless explicitly changing an approved feature.
- Keep nutrition estimation, external food databases, barcode scanning and broader macro tracking out of the approved scope.

## Data and privacy

- Protect existing localStorage data: fl_food_YYYY-MM-DD, fl_weight, fl_goals, fl_recent and any new versioned records or settings. Use backward-compatible, idempotent migrations; preserve historical date keys and nutrient values, and do not clear data. Test with legacy fixtures before shipping changes.
- Do not upload or expose personal food/weight data, add telemetry or introduce cloud synchronization without explicit approval. Use synthetic test data and never commit actual personal logs or credentials.
- Use stable record IDs and snapshot logged nutrient values; updating a favorite must not rewrite historical entries.
- Treat unknown/missing values separately from explicit zero. Validate input and imports, render user-provided strings safely, and report persistence errors rather than silently claiming success.
- Use a consistent device-local calendar-day model, not UTC truncation for local date keys. Preserve stored dates when traveling; test midnight and daylight-saving behavior.
- Historical goal changes and completeness cannot be inferred from old data. Track new information prospectively, label uncertainty and never fabricate history.

## Design and accessibility

- Prioritize quick, one-handed iPhone workflows and low cognitive load. Make calories and protein the primary daily metrics, the food log readily visible, and common foods easy to repeat. Weight remains available but secondary.
- Use clear navigation, a prominent primary logging action, meaningful labels, and visible edit/undo affordances. Prefer a few useful controls over dense dashboards.
- Maintain safe-area support, light/dark mode, accessible contrast, keyboard navigation, semantic labels and generous touch targets (aim for 44px). Use at least 16px text inputs where practical to avoid unwanted mobile zoom; verify keyboard and standalone behavior where possible.
- Use neutral, factual language for intake and weight; user-defined targets are optional and should not be presented as judgments or prescriptions.
- Charts: separate metrics by unit; blue calories, green protein, amber weight. Intake uses zero-based bars with daily/weekly/monthly granularity per ROADMAP.md. Weight uses measured dots and explicitly calculated averages with straight segments, not decorative curved interpolation. Clearly show missing periods, coverage, partial current-day data and applicable target references. Avoid overcrowded labels.

## Testing and review

- Test the changed flows and regression paths using synthetic data, including adding, repeating, editing, deleting/undoing foods, switching dates, saving goals, logging weight and persistence on reload where relevant.
- Add focused deterministic tests for data migrations, date calculations, validation and chart aggregation. Keep testing lightweight; document how to run tests.
- Inspect representative iPhone-width layouts in light and dark mode; check the home-screen and touch/keyboard behavior on real iOS when available. Distinguish actual device tests from desktop simulation or code review.
- Before opening a PR, inspect the diff for unrelated changes and data risks. Report exactly which checks passed, failed or could not be performed. Do not imply real-device verification unless performed.
