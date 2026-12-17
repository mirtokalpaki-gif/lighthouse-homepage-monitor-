import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import lighthouse from "lighthouse";
import { buildDashboard } from "./dashboard-lib.js";

const ROOT = process.cwd();
const config = JSON.parse(await fs.readFile(path.join(ROOT, "config.json"), "utf8"));
const timestamp = new Date();
const runId = timestamp.toISOString().replaceAll(":", "-").replaceAll(".", "-");
const runDir = path.join(ROOT, "reports", "history", runId);
await fs.mkdir(runDir, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  args: [
    "--remote-debugging-port=9222",
    "--no-sandbox",
    "--disable-dev-shm-usage"
  ]
});

const results = [];
const errors = [];

try {
  // Playwright verifies each target can be reached and captures a reference screenshot.
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  for (const site of config.sites) {
    let availability = { ok: false };
    try {
      const response = await page.goto(site.url, {
        waitUntil: "domcontentloaded",
        timeout: config.navigationTimeoutMs
      });
      await page.waitForTimeout(config.settleMs);
      availability = {
        ok: Boolean(response && response.status() < 400),
        status: response?.status() ?? null,
        finalUrl: page.url(),
        title: await page.title()
      };
      const safeName = site.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      await page.screenshot({ path: path.join(runDir, `${safeName}-playwright.png`), fullPage: true })
        .catch(() => {});
    } catch (error) {
      availability = { ok: false, error: String(error.message || error) };
      errors.push({ site: site.name, stage: "playwright", error: availability.error });
    }

    for (const device of config.runs) {
      try {
        const options = device === "mobile"
          ? {
              formFactor: "mobile",
              screenEmulation: { mobile: true, width: 390, height: 844, deviceScaleFactor: 1, disabled: false },
              emulatedUserAgent: undefined
            }
          : {
              formFactor: "desktop",
              screenEmulation: { mobile: false, width: 1365, height: 768, deviceScaleFactor: 1, disabled: false }
            };

        const audit = await lighthouse(site.url, {
          port: 9222,
          output: "json",
          logLevel: "error",
          onlyCategories: config.lighthouseCategories,
          ...options
        });

        const lhr = audit.lhr;
        const audits = lhr.audits;
        results.push({
          site: site.name,
          url: site.url,
          device,
          availability,
          fetchedAt: timestamp.toISOString(),
          finalUrl: lhr.finalDisplayedUrl || site.url,
          lighthouseVersion: lhr.lighthouseVersion,
          scores: Object.fromEntries(
            config.lighthouseCategories.map(category => [
              category,
              lhr.categories[category]?.score == null
                ? null
                : Math.round(lhr.categories[category].score * 100)
            ])
          ),
          metrics: {
            fcp: audits["first-contentful-paint"]?.numericValue ?? null,
            lcp: audits["largest-contentful-paint"]?.numericValue ?? null,
            cls: audits["cumulative-layout-shift"]?.numericValue ?? null,
            inp: audits["interaction-to-next-paint"]?.numericValue ?? null,
            tbt: audits["total-blocking-time"]?.numericValue ?? null,
            speedIndex: audits["speed-index"]?.numericValue ?? null,
            ttfb: audits["server-response-time"]?.numericValue ?? null
          },
          opportunities: Object.values(audits)
            .filter(a => a.details?.type === "opportunity" && a.score !== null && a.score < 1)
            .sort((a, b) => (b.details?.overallSavingsMs || 0) - (a.details?.overallSavingsMs || 0))
            .slice(0, 5)
            .map(a => ({
              title: a.title,
              displayValue: a.displayValue || "",
              savingsMs: a.details?.overallSavingsMs ?? 0
            }))
        });
      } catch (error) {
        const message = String(error.message || error);
        errors.push({ site: site.name, device, stage: "lighthouse", error: message });
        results.push({
          site: site.name, url: site.url, device, fetchedAt: timestamp.toISOString(),
          availability, error: message, scores: {}, metrics: {}, opportunities: []
        });
      }
    }
  }
} finally {
  await browser.close();
}

const report = {
  runId,
  generatedAt: timestamp.toISOString(),
  sites: config.sites,
  results,
  errors
};

await fs.writeFile(path.join(runDir, "report.json"), JSON.stringify(report, null, 2));
await fs.writeFile(path.join(ROOT, "reports", "latest.json"), JSON.stringify(report, null, 2));
await buildDashboard(ROOT);
console.log(`Monitoring complete. Report: ${path.join("reports", "history", runId, "report.json")}`);
if (errors.length) console.warn(`${errors.length} check(s) failed. See report.errors.`);
