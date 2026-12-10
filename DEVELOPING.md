# Developing

21YunBox China Optimizer for Cloudflare (Pages and Workers). This file is for maintainers; it isn't shipped to npm (see `files` in `package.json`).

## Layout

| File | What it does |
|---|---|
| `bin/21yunbox-china-optimizer.js` | CLI entry point. The build step always exits 0. |
| `src/cli.js` | Three commands: the build step (prints only in CI, on production deploys), `init` and `status`. |
| `src/project.js` | `init`: detects Workers or Pages, creates the project ID, and adds the step to wrangler's `[build]` or to the `build` script in `package.json`. |
| `src/jsonc.js` | Reads `wrangler.jsonc` (comments and trailing commas allowed). Writes back with a minimal text insertion. |
| `src/lookup.js` | `GET https://app.21cloudbox.com/api/connect/v1/cloudflare/status?project=…` with a 3-second timeout. Never throws. |
| `src/summary.js` | Builds the status text for each state. Pure function. |
| `src/messages.js` | Every string the package prints. |

## Tests

```bash
npm test
```

Node 22 or later (`node --test`, no dependencies). The tests run the inserted build line through `sh` (a failing original build still fails; a missing command still succeeds), give up on a slow status API after 3 seconds, stay silent for preview deploys and `wrangler dev`, and cover the different `wrangler.jsonc`, `wrangler.toml` and `package.json` layouts.

## Releasing

1. Update `version` in `package.json` and run `npm test`.
2. `npm publish` (the npm account uses two-factor authentication).
