
import fs from "node:fs/promises";
import path from "node:path";
import lighthouse from "lighthouse";
import { buildDashboard } from "./dashboard-lib.js";

const ROOT = process.cwd();

const config = JSON.parse(
  await fs.readFile(path.join(ROOT, "config.json"), "utf8")
);

const timestamp = new Date();
const runId = timestamp.toISOString()
  .replaceAll(":", "-")
  .replaceAll(".", "-");

const runDir = path.join(ROOT, "reports", "history", runId);

await fs.mkdir(runDir, { recursive: true });

const results = [];
const errors = [];

for (const site of config.sites) {
  console.log(`\n================================`);
  console.log(`Website: ${site.name}`);
  console.log(`URL: ${site.url}`);
  console.log(`================================`);

  for (const device of config.runs) {
    console.log(`Starting Lighthouse: ${site.name} - ${device}`);

    try {
      const isMobile = device === "mobile";

      const options = {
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

      // Lighthouse launches and manages its own Chrome instance.
const audit = await lighthouse(site.url, {
  ...options,
  port: undefined,
  chromePath: process.env.CHROME_PATH
});
      if (!audit || !audit.lhr) {
        throw new Error("Lighthouse returned no report.");
      }

      const lhr = audit.lhr;
      const audits = lhr.audits;

      const result = {
        site: site.name,
        url: site.url,
        device,
        availability: {
          ok: true
        },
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
          .filter(
            a =>
              a.details?.type === "opportunity" &&
              a.score !== null &&
              a.score < 1
          )
          .sort(
            (a, b) =>
              (b.details?.overallSavingsMs || 0) -
              (a.details?.overallSavingsMs || 0)
          )
          .slice(0, 5)
          .map(a => ({
            title: a.title,
            displayValue: a.displayValue || "",
            savingsMs: a.details?.overallSavingsMs ?? 0
          }))
      };

      results.push(result);

      console.log(
        `Completed: ${site.name} - ${device} | Performance: ${
          result.scores.performance ?? "N/A"
        }`
      );

    } catch (error) {
      const message = String(error.message || error);

      console.error(
        `FAILED: ${site.name} - ${device}: ${message}`
      );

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
        availability: {
          ok: false
        },
        error: message,
        scores: {},
        metrics: {},
        opportunities: []
      });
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

console.log("\n================================");
console.log("MONITORING COMPLETE");
console.log(`Successful audits: ${results.filter(r => !r.error).length}/6`);
console.log(`Failed audits: ${errors.length}`);
console.log("HTML dashboard generated.");
console.log("================================");

if (errors.length) {
  console.warn("Some checks failed. See report.errors.");
}
