# Homepage Lighthouse Monitoring

Automated Lighthouse audits for the three configured ordering homepages, in mobile and desktop profiles. Playwright performs a reachability check and captures a screenshot; Lighthouse produces the performance audits.

## Included URLs

- https://cwo.test.foodtec.dev/ordering/47284/menu
- https://cwo.test.foodtec.dev/ordering/284/
- https://cwo.test.foodtec.dev/ordering/113/

## Requirements

- Node.js 20+
- Google Chrome/Chromium (installed by Playwright)
- Network access from the runner to `cwo.test.foodtec.dev`

## Run locally

```bash
npm install
npx playwright install --with-deps chromium
npm run monitor
```

Open `reports/index.html` in a browser. Raw JSON is saved to:
- `reports/latest.json`
- `reports/history/<run-id>/report.json`

## GitHub Actions setup

1. Create a GitHub repository and push this project to its `main` branch.
2. Ensure Actions are enabled and the workflow has permission to write repository contents:
   **Settings → Actions → General → Workflow permissions → Read and write permissions**.
3. Run **Actions → Homepage Lighthouse Monitoring → Run workflow** once to verify.
4. The included schedule runs at 07:15 UTC on the 1st and 15th of each month.

### About the schedule

GitHub Actions cron uses calendar dates, so `1,15` is approximately twice a month, not an exact rolling 14-day interval. If an exact 14-day interval is required, use a weekly scheduled workflow plus a persisted last-run timestamp gate, or an external scheduler.

## Important access note

The configured host is a `test` subdomain. The GitHub-hosted runner must be able to reach it without a private VPN, IP allowlist, internal DNS, or interactive authentication. If the test environment is private, use a self-hosted GitHub Actions runner inside the network. Do not put credentials in `config.json`; use GitHub Actions Secrets and add an authentication setup only if the site requires it.

## What is measured

Lighthouse categories:
- Performance
- Accessibility
- Best Practices
- SEO

Performance metrics recorded where available:
- FCP, LCP, CLS, INP, TBT, Speed Index, server response time

INP is a field metric and may not be available in a standard Lighthouse lab audit. TBT is the lab responsiveness proxy. For real-user INP, connect Chrome UX Report (CrUX) or your analytics/RUM source.

## Interpretation

Lighthouse scores can vary because of server load, network conditions, cache state and runner resources. Compare repeated trends, and avoid treating a single score as a definitive production ranking.
