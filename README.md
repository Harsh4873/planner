# Planner

A private, local-first planner for harsh.bet/planner. Right now it is a placeholder page that says "Planner, coming soon".

Live at [harsh.bet/planner](https://harsh.bet/planner/). Docs at [harsh.bet/planner/documentation](https://harsh.bet/planner/documentation/).

## Principles

- Private by default. Nothing is sent anywhere.
- Local-first. When there is real data it will live in this browser, on the owner's device.
- Missing data stays missing. Nothing is invented to fill a gap.

## Local checks

```bash
npm ci
npm test
npm run typecheck
npm run build
```

Dev server: http://localhost:5173/planner/

## Deployment

Pushes to `main` run `.github/workflows/deploy-pages.yml`, which tests, type-checks, builds and deploys `dist/` with GitHub Pages. The user site `Harsh4873/harsh4873.github.io` carries the harsh.bet domain, so this repository is served at `/planner/` because it is named `planner`. This repository has no `CNAME` file.
