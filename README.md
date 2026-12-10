# 21YunBox China Optimizer for Cloudflare

Run your Cloudflare site in mainland China. We handle the ICP filing, and the 21YunBox Optimizer delivers your site inside mainland China. Your site stays on Cloudflare Pages or Workers.

This package shows where your 21YunBox China Optimizer request stands in each production deploy. It never fails a deploy.

## Get started

```bash
npm install -D @21yunbox/cloudflare-china-optimizer
npx 21yunbox-china-optimizer init
```

`init` adds one step to your project and prints its project ID:

- **Workers:** the `build` command in `wrangler.jsonc` or `wrangler.toml`. `wrangler deploy` runs it on every deploy.
- **Pages, and Workers on the Cloudflare Vite plugin:** the `build` script in `package.json`.

If you use Cloudflare's Worker Previews, your Wrangler configuration needs a `previews` block. Without it, preview builds stop before this step runs.

Then get started on the web with your origin domain and email: https://app.21cloudbox.com/connect/cloudflare/

If you work with an AI coding agent, it can follow [our instructions for AI agents](https://www.21cloudbox.com/ai-agents.html) to do both steps; you confirm by email.

Good to know: a person from our team replies within 24–48 hours. The ICP filing needs a legal entity in mainland China and takes weeks, not days. If your site qualifies, you'll get a plan and a quote before anything starts.

## What it sends

Only the project ID that `init` created and the package version. The answer carries the request's status and dates, never your contact details. Local builds, `wrangler dev` and Workers preview deploys don't look anything up. Cloudflare Pages doesn't mark which builds are previews, so Pages previews show the status too.

| Variable | Default | What it does |
|---|---|---|
| `YB_CHINA_OPTIMIZER_OFFLINE` | `false` | Set to `true` to skip the status check. |

## Commands

| Command | What it does |
|---|---|
| `npx 21yunbox-china-optimizer init` | Adds the step and prints the project ID. Running it again keeps the same ID. |
| `npx 21yunbox-china-optimizer status` | Shows where the request stands, from anywhere. |

## License

Apache-2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
