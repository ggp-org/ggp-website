# ggp-website

Main GGP.org portal, match/player/game viewer, documentation hub, kiosk, and shared UI library powering `www.ggp.org`.

## Architecture

- **`packages/ggp-ui/` (`@ggp/ui`):** Shared dark-mode design system, unified header/footer shell, omni-search, cross-subdomain auth menu, and pure-JS XSLT renderer (`xslt-processor` inside sandboxed iframes — does not rely on removed browser `XSLTProcessor` APIs).
- **`web/`:** React 19 + Vite 6 + React Router 7 + TypeScript SPA serving the splash page, `/view/*` match/live/player/game/report viewers, `/kiosk/`, and `/docs/` hub.
- **Hosting:** Static hosting via Firebase Hosting (`firebase.json`), with a custom dark `404.html`.

## Local Development & Deployment

With `ggp-repository` checked out alongside (needed by `@ggp/ui` XSLT tests):

```bash
# Build and test @ggp/ui
cd packages/ggp-ui && npm ci && npm run build && npm test

# Test and build the main web SPA
cd ../../web && npm ci && npm test && npm run build
```

Using the unified CLI from `ggp-appengine`:

```bash
../ggp-appengine/tools/ggp test website
../ggp-appengine/tools/ggp build website
../ggp-appengine/tools/ggp deploy website
```

Legacy pre-modernization code is preserved at tag `legacy-gae-java7`.
