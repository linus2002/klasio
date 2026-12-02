// Development helper: list server actions in the production build, grouped by source file.
//   node scripts/list-actions.mjs [filter]
import { readFileSync } from "node:fs";

const filter = process.argv[2] ? new RegExp(process.argv[2]) : null;
const manifest = JSON.parse(readFileSync(".next/server/server-reference-manifest.json", "utf8")).node;
const byFile = new Map();
for (const v of Object.values(manifest)) {
  const file = v.filename.split(/[\\/]src[\\/]/)[1] ?? v.filename;
  if (!byFile.has(file)) byFile.set(file, new Set());
  byFile.get(file).add(v.exportedName);
}
for (const [file, names] of byFile) {
  if (filter && !filter.test(file)) continue;
  console.log(`${file} → ${[...names].join(", ")}`);
}
