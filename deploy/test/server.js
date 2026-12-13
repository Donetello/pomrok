// Stands in for both Pomrok images, so that pomrok-deploy meets every kind of broken release.
const { createServer } = require("node:http");
const { appendFileSync, existsSync, readFileSync } = require("node:fs");

const { ROLE, BEHAVIOUR } = process.env;
const state = "/app/data/state.toml";
let healthy = BEHAVIOUR !== "never-healthy";

if (BEHAVIOUR === "crash") throw new Error("broken on purpose");
if (BEHAVIOUR === "needs-file" && !existsSync("/app/data/allowed")) throw new Error("refusing on purpose");
if (BEHAVIOUR === "dies-later") setTimeout(() => { healthy = false; process.exit(1); }, 12_000);
if (BEHAVIOUR === "turns-bad") setTimeout(() => { healthy = false; }, 9_000);
if (ROLE === "api") {
  readFileSync(state);
  if (BEHAVIOUR === "writes-then-fails") { appendFileSync(state, "# written by the new version\n"); healthy = false; }
}

const page = BEHAVIOUR === "no-game" ? "<main></main>" : '<section id="battleground"></section>';
createServer((_, response) => {
  response.statusCode = healthy ? 200 : 503;
  response.end(ROLE === "web" ? page : "{}");
}).listen(ROLE === "web" ? 3000 : 3001);
process.once("SIGTERM", () => process.exit(0));
