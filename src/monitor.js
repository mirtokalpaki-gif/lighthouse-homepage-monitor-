
import fs from "node:fs/promises";
import path from "node:path";
import lighthouse from "lighthouse";
import * as chromeLauncher from "chrome-launcher";
import { buildDashboard } from "./dashboard-lib.js";

const ROOT = process.cwd();
const config = JSON.parse(
  await fs.readFile(path.join(ROOT, "config.json"), "utf8")
);

const timestamp = new Date();
const runId = timestamp.toISOString().replaceAll(":", "-").replaceAll(".", "-");
const runDir = path.join(ROOT, "reports", "history", runId);

await fs.mkdir(runDir, { recursive: true });

const results = [];
const errors = [];

for (const site of config.sites) {
  for (const device of config.runs) {
    let chrome;

    try {
      const isMobile = device === "mobile";

      chrome = await chromeLauncher.launch({
        chromePath: process.env.CHROME_PATH || undefined,
        chromeFlags: [
          "--headless",
          "--no-sandbox",
          "--disable-dev-shm-usage"
        ]
      });

      const options = {
        port: chrome.port,
        output: "json",
        logLevel: "error",
        onlyCategories: config.lighthouseCategories,
        formFactor: isMobile ? "mobile" : "desktop",
        screenEmulation: {
          mobile: isMobile,
          width: isMobile ? 390 : 1365,
          height: isMobile ? 844 : 768,
          deviceScaleFactor: 1,
          disabled: false
        }
      };

      const audit = await lighthouse(site.url, options);
      const lhr = audit.lhr;
      const audits = lhr.audits;

      results.push({
        site: site.name,
        url: site.url,
        device,
        fetchedAt: timestamp.toISOString(),
       requestedUrl: lhr.requestedUrl,
finalUrl: lhr.finalDisplayedUrl || site.url,
mainDocumentUrl: lhr.mainDocumentUrl,
runtimeError: lhr.runtimeError ?? null,
runWarnings: lhr.runWarnings ?? [],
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
          .filter(a =>
            a.details?.type === "opportunity" &&
            a.score !== null &&
            a.score < 1
          )
          .sort((a, b) =>
            (b.details?.overallSavingsMs || 0) -
            (a.details?.overallSavingsMs || 0)
          )
          .slice(0, 5)
          .map(a => ({
            title: a.title,
            displayValue: a.displayValue || "",
            savingsMs: a.details?.overallSavingsMs ?? 0
          }))
      });

      console.log(`Completed: ${site.name} (${device})`);

    } catch (error) {
      const message = String(error.message || error);

      errors.push({
        site: site.name,
        device,
        stage: "lighthouse",
        error: message
      });

      results.push({
        site: site.name,
        url: site.url,
        device,
        fetchedAt: timestamp.toISOString(),
        error: message,
        scores: {},
        metrics: {},
        opportunities: []
      });

      console.error(`Failed: ${site.name} (${device}): ${message}`);

    } finally {
      if (chrome) {
         await chrome.kill();      }
    }
  }
}

const report = {
  runId,
  generatedAt: timestamp.toISOString(),
  sites: config.sites,
  results,
  errors
};

await fs.writeFile(
  path.join(runDir, "report.json"),
  JSON.stringify(report, null, 2)
);

await fs.writeFile(
  path.join(ROOT, "reports", "latest.json"),
  JSON.stringify(report, null, 2)
);

await buildDashboard(ROOT);

console.log("Monitoring finished.");
console.log(`Report saved in reports/history/${runId}/report.json`);

if (errors.length) {
  console.warn(`${errors.length} check(s) failed. See report.errors.`);
}
