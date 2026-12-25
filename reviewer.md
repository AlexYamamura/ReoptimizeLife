# Reviewer Process

## Purpose
Document the code-review workflow for the Cardsemble project (and this repository) so review artifacts don't accumulate indefinitely.

## Screenshot / PNG cleanup during code review
PNG screenshots are sometimes captured during code review or debugging to verify visual changes, layout fixes, or calculator behavior.

**Rule:** PNGs created during code review are temporary review artifacts only. They must NOT be left in the repository after review is complete.

### Cleanup steps (run at the end of every review session)
1. Identify review-created PNGs (typically named to describe the change being reviewed, e.g. `tax-marriage-*`, `*-screenshot.png`, `*-before-*.png`, `*-after-*.png`, `*-fix.png`, `*-verification.png`).
2. Delete the temporary review PNGs.
3. Verify no intended/committed images were removed.
4. Commit the cleanup if appropriate.

### What to keep
- Permanent product images/assets that are referenced by the application or documentation.
- Any PNG that is intentionally committed as part of a feature.

### What to delete
- One-off debugging/review screenshots that are not referenced by code or docs.
- Duplicate/iteration screenshots from the same review cycle (e.g. `-v2`, `-before`, `-after`, `-fix`, `-verification` variants).

## General review checklist
- [ ] Verify the change against the original request.
- [ ] Check for regressions and edge cases.
- [ ] Run applicable project checks/tests (`flutter analyze` for Flutter, etc.).
- [ ] Inspect the diff before committing.
- [ ] Clean up all temporary review artifacts (PNGs, scratch files, debug output).
- [ ] Update documentation if behavior changed.
