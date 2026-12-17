import { buildDashboard } from "./dashboard-lib.js";
await buildDashboard(process.cwd());
console.log("Dashboard generated at reports/index.html");
