import { readdir, readFile, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const errors = [];

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

function frontmatter(source) {
  const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return null;
  const data = {};
  for (const line of match[1].split(/\r?\n/)) {
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    data[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
  }
  return data;
}

if (!await exists(join(root, "AGENTS.md"))) errors.push("missing AGENTS.md");

const skillsDir = join(root, ".cursor/skills");
const skillNames = (await readdir(skillsDir, { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

const expected = [
  "pomrok-combat",
  "pomrok-monitoring",
  "pomrok-quality",
  "pomrok-release",
  "pomrok-review",
  "pomrok-telegram",
  "pomrok-web",
  "pomrok-world",
];

for (const name of expected) {
  if (!skillNames.includes(name)) errors.push(`missing skill ${name}`);
}

for (const name of skillNames) {
  const skillPath = join(skillsDir, name, "SKILL.md");
  if (!await exists(skillPath)) {
    errors.push(`missing ${name}/SKILL.md`);
    continue;
  }
  const source = await readFile(skillPath, "utf8");
  const data = frontmatter(source);
  if (!data) {
    errors.push(`${name}: missing frontmatter`);
    continue;
  }
  if (data.name !== name) errors.push(`${name}: frontmatter name is ${data.name}`);
  if (!data.description) errors.push(`${name}: missing description`);
  if (source.split(/\r?\n/).length > 500) errors.push(`${name}: SKILL.md exceeds 500 lines`);
}

for (const rule of ["ukrainian-copy.mdc", "state-compat.mdc"]) {
  const rulePath = join(root, ".cursor/rules", rule);
  if (!await exists(rulePath)) errors.push(`missing rule ${rule}`);
  else if (!frontmatter(await readFile(rulePath, "utf8"))) errors.push(`${rule}: missing frontmatter`);
}

const reviewer = join(root, ".cursor/agents/pomrok-reviewer.md");
if (!await exists(reviewer)) errors.push("missing pomrok-reviewer agent");
else {
  const data = frontmatter(await readFile(reviewer, "utf8"));
  if (!data?.name || !data?.description) errors.push("pomrok-reviewer: incomplete frontmatter");
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}

console.log(`harness ok: ${skillNames.length} skills`);
