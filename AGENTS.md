# Agent & Contributor Rules (`ggp-website`)

Read `../ggp-appengine/COMPATIBILITY.md` before modifying viewer/API integrations or docs.

## Non-Negotiable Invariants
1. **Respect the four ecosystem invariants**:
   - Published GDL rulesheets on `games.ggp.org` are immutable.
   - The GGP host ↔ player wire protocol stays strictly spec-compliant.
   - `games.ggp.org` read API and `matches.ggp.org` / `matchbox.ggp.org` publish & read interfaces stay backwards compatible with older `ggp-base` clients.
2. **UI copy**: Never mention internal codenames (`Apollo`, `Bellerophon`) or hosting platform implementation details (`Google Cloud`, `App Engine`, `Cloud Run`, `Firebase`) in user-facing UI text.

Run `../ggp-appengine/tools/ggp check` before committing or deploying.
