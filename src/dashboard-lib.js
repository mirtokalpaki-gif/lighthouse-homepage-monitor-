import fs from "node:fs/promises";
import path from "node:path";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[c]));

function scoreClass(score) {
  if (score == null) return "na";
  return score >= 90 ? "good" : score >= 50 ? "mid" : "poor";
}
function scoreCell(score) {
  return `<span class="score ${scoreClass(score)}">${score == null ? "—" : score}</span>`;
}
function metric(value, unit = "ms") {
  return value == null ? "—" : `${unit === "ms" ? Math.round(value) : Number(value).toFixed(3)}${unit === "ms" ? " ms" : ""}`;
}

export async function buildDashboard(root) {
  const historyDir = path.join(root, "reports", "history");
  let dirs = [];
  try { dirs = (await fs.readdir(historyDir, { withFileTypes: true })).filter(d => d.isDirectory()).map(d => d.name).sort(); } catch {}
  const reports = [];
  for (const dir of dirs) {
    try { reports.push(JSON.parse(await fs.readFile(path.join(historyDir, dir, "report.json"), "utf8"))); } catch {}
  }
  const latest = reports.at(-1) || null;
  const previous = reports.at(-2) || null;

  const rows = latest?.results.map(r => {
    const old = previous?.results.find(x => x.site === r.site && x.device === r.device);
    const p = r.scores?.performance ?? null;
    const oldP = old?.scores?.performance ?? null;
    const delta = p == null || oldP == null ? "—" : `${p - oldP > 0 ? "+" : ""}${p - oldP}`;
    return `<tr>
      <td><strong>${esc(r.site)}</strong><small>${esc(r.url)}</small></td>
      <td>${esc(r.device)}</td>
      <td>${scoreCell(p)} <small class="delta">${delta} vs previous</small></td>
      <td>${scoreCell(r.scores?.accessibility)}</td>
      <td>${scoreCell(r.scores?.["best-practices"])}</td>
      <td>${scoreCell(r.scores?.seo)}</td>
      <td>${metric(r.metrics?.lcp)}</td>
      <td>${metric(r.metrics?.cls, "cls")}</td>
      <td>${metric(r.metrics?.inp)}</td>
      <td>${metric(r.metrics?.tbt)}</td>
    </tr>`;
  }).join("") || `<tr><td colspan="10">No monitoring results yet. Run npm run monitor.</td></tr>`;

  const historyRows = reports.slice().reverse().map(report => {
    const scores = report.results.filter(r => r.device === "mobile").map(r => r.scores?.performance).filter(v => v != null);
    const avg = scores.length ? Math.round(scores.reduce((a,b) => a+b, 0) / scores.length) : null;
    return `<tr><td>${esc(new Date(report.generatedAt).toLocaleString())}</td><td>${report.results.length}</td><td>${scoreCell(avg)}</td><td><a href="history/${encodeURIComponent(report.runId)}/report.json">JSON</a></td></tr>`;
  }).join("");

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Homepage Performance Monitor</title>
<style>
:root{color-scheme:light;--bg:#f5f7fb;--card:#fff;--ink:#172033;--muted:#667085;--line:#e6eaf0}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.5 Inter,system-ui,-apple-system,Segoe UI,sans-serif}
main{max-width:1440px;margin:36px auto;padding:0 22px}.top{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;margin-bottom:24px}
h1{font-size:28px;letter-spacing:-.7px;margin:0}p{color:var(--muted);margin:5px 0 0}.stamp{color:var(--muted);font-size:12px}
.cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin-bottom:20px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px;box-shadow:0 2px 8px #10182808}
.kicker{font-size:12px;color:var(--muted)}.big{font-size:30px;font-weight:750;margin-top:5px}
section{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px;margin:18px 0;overflow:hidden}
h2{font-size:17px;margin:0 0 14px} .scroll{overflow-x:auto}
table{width:100%;border-collapse:collapse;min-width:1000px}th,td{text-align:left;padding:12px 10px;border-bottom:1px solid var(--line);white-space:nowrap}
th{font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}td small{display:block;color:var(--muted);max-width:250px;overflow:hidden;text-overflow:ellipsis}
.score{display:inline-flex;min-width:42px;justify-content:center;padding:4px 8px;border-radius:8px;font-weight:750}
.good{background:#e8f7ee;color:#167344}.mid{background:#fff4db;color:#946200}.poor{background:#ffebeb;color:#b42318}.na{background:#eef1f5;color:#667085}
.delta{font-size:11px;margin-top:4px}.foot{font-size:12px;color:var(--muted);margin-top:16px}
a{color:#2458c6;text-decoration:none}a:hover{text-decoration:underline}
@media(max-width:700px){main{margin:22px auto;padding:0 12px}.top{display:block}.stamp{margin-top:10px}.cards{grid-template-columns:1fr}}
</style></head><body><main>
<div class="top"><div><h1>Homepage Performance Monitor</h1><p>Three ordering homepages · Lighthouse · Mobile + Desktop</p></div>
<div class="stamp">Latest run: ${latest ? esc(new Date(latest.generatedAt).toLocaleString()) : "Not run yet"}</div></div>
<div class="cards">
<div class="card"><div class="kicker">Websites monitored</div><div class="big">3</div></div>
<div class="card"><div class="kicker">Device profiles</div><div class="big">2</div></div>
<div class="card"><div class="kicker">Completed audit results</div><div class="big">${latest ? latest.results.filter(r => r.scores?.performance != null).length : 0}/6</div></div>
</div>
<section><h2>Latest Lighthouse results</h2><div class="scroll"><table><thead><tr>
<th>Website</th><th>Device</th><th>Performance</th><th>Accessibility</th><th>Best practices</th><th>SEO</th><th>LCP</th><th>CLS</th><th>INP</th><th>TBT</th>
</tr></thead><tbody>${rows}</tbody></table></div>
<div class="foot">Scores are Lighthouse lab results. INP may be unavailable in a lab run; use field data / CrUX where available for real-user INP.</div></section>
<section><h2>Run history</h2><div class="scroll"><table><thead><tr><th>Run date</th><th>Audits</th><th>Average mobile performance</th><th>Raw data</th></tr></thead><tbody>${historyRows || "<tr><td colspan='4'>No history yet.</td></tr>"}</tbody></table></div></section>
<div class="foot">Generated automatically. Lighthouse results vary with network, server load, cache state and test environment. Compare trends across runs rather than treating one score as absolute.</div>
</main></body></html>`;
  await fs.writeFile(path.join(root, "reports", "index.html"), html);
}
