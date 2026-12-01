# Promptly Visual Agent Scheduler

This Cloudflare Worker is the external scheduler for the Promptly Visual Trend Generator.

Flow:

Cloudflare Cron -> GitHub API workflow_dispatch -> visual-trend-generator.yml

It intentionally does not contain the GitHub token. Set it as a Cloudflare Worker secret named GITHUB_TOKEN.

## One-time setup

1. Create a GitHub fine-grained token with access to this repository and Actions: Read and write.
2. In the Cloudflare Worker, add the token as the secret `GITHUB_TOKEN`.
3. Deploy this worker with Wrangler.
4. The cron runs at minute 10 and 40 of every hour (UTC). Cloudflare Cron schedules are UTC.

The worker dispatches the workflow on the `main` branch.
