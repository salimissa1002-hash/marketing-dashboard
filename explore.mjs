import { mkdirSync, writeFileSync } from "node:fs";
process.loadEnvFile();

const BASE = "https://services.leadconnectorhq.com";
const { GHL_API_KEY, GHL_LOCATION_ID } = process.env;

async function get(path) {
  const res = await fetch(BASE + path, {
    headers: {
      Authorization: `Bearer ${GHL_API_KEY}`,
      Version: "2021-07-28",
      Accept: "application/json",
    },
  });
  if (!res.ok) throw new Error(`${res.status} on ${path}`);
  return res.json();
}

// 1) Find the pipeline and its stages
const { pipelines } = await get(`/opportunities/pipelines?locationId=${GHL_LOCATION_ID}`);
const pipeline = pipelines.find((p) => p.name === "Sales Pipeline");
const stageName = {};
console.log("Stages of Sales Pipeline, in order:");
pipeline.stages.forEach((s, i) => {
  stageName[s.id] = s.name;
  console.log(`  ${i + 1}. ${s.name}`);
});

// 2) Download all its opportunities (page by page)
const all = [];
const seen = new Set();
for (let page = 1; page <= 50; page++) {
  const data = await get(
    `/opportunities/search?location_id=${GHL_LOCATION_ID}&pipeline_id=${pipeline.id}&limit=100&page=${page}`
  );
  const batch = data.opportunities || [];
  for (const o of batch) if (!seen.has(o.id)) { seen.add(o.id); all.push(o); }
  if (batch.length < 100) break;
}

// 3) Save the raw data (folder "raw" is protected by .gitignore)
mkdirSync("raw", { recursive: true });
writeFileSync("raw/opportunities.json", JSON.stringify(all, null, 2));

// 4) Print a safe summary
const count = (arr) => arr.reduce((m, k) => ((m[k] = (m[k] || 0) + 1), m), {});
console.log("\nTotal opportunities:", all.length);
console.log("By stage:", count(all.map((o) => stageName[o.pipelineStageId] ?? "UNKNOWN STAGE")));
console.log("By status:", count(all.map((o) => o.status)));
console.log("By source:", count(all.map((o) => o.source || "(empty)")));

const values = all.map((o) => o.monetaryValue ?? 0).sort((a, b) => a - b);
console.log("Deal value: min", values[0], "| median", values[Math.floor(values.length / 2)], "| max", values.at(-1));
console.log("Deals with value 0 or empty:", values.filter((v) => !v).length);

const dates = all.map((o) => o.createdAt).filter(Boolean).sort();
console.log("Created between:", dates[0], "and", dates.at(-1));
console.log("Fields available:", Object.keys(all[0] || {}).join(", "));