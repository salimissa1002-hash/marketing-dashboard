import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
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

// --- Load pipeline stages and the raw data ---
const { pipelines } = await get(`/opportunities/pipelines?locationId=${GHL_LOCATION_ID}`);
const pipeline = pipelines.find((p) => p.name === "Sales Pipeline");
const stageName = Object.fromEntries(pipeline.stages.map((s) => [s.id, s.name]));
const stageOrder = pipeline.stages.map((s) => s.name);
const raw = JSON.parse(readFileSync("raw/opportunities.json", "utf8"));

const count = (arr) => arr.reduce((m, k) => ((m[k] = (m[k] || 0) + 1), m), {});
const tagsOf = (o) => (o.contact?.tags || []).map((t) => t.toLowerCase());

// --- Exclusion rules (first matching rule wins) ---
const RULES = [
  { reason: "Test record",
    test: (o, t) => t.includes("leadpulse-test") || /^test\b/i.test(o.name || "") },
  { reason: "Demo/sandbox filler data",
    test: (o, t) => t.includes("demo-data") || t.includes("sandbox") },
  { reason: "Not the agency's data (no dash-project tag)",
    test: (o, t) => !t.includes("dash-project") },
  { reason: "Unknown pipeline stage",
    test: (o) => !stageName[o.pipelineStageId] },
];

const excluded = [];
const kept = [];
for (const o of raw) {
  const rule = RULES.find((r) => r.test(o, tagsOf(o)));
  if (rule) excluded.push({ id: o.id, name: o.name, reason: rule.reason });
  else kept.push(o);
}

// --- Duplicates: same person name or same email, keep the earliest ---
const seen = new Set();
const deduped = [];
kept.sort((a, b) => (a.createdAt || "").localeCompare(b.createdAt || ""));
for (const o of kept) {
  const name = (o.contact?.name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const email = (o.contact?.email || "").trim().toLowerCase();
  const keys = [name, email].filter(Boolean);
  if (keys.some((k) => seen.has(k))) {
    excluded.push({ id: o.id, name: o.name, reason: "Duplicate contact" });
    continue;
  }
  keys.forEach((k) => seen.add(k));
  deduped.push(o);
}

// --- Deal value checks (flag, don't delete) ---
const positive = deduped.map((o) => o.monetaryValue || 0).filter((v) => v > 0).sort((a, b) => a - b);
const median = positive[Math.floor(positive.length / 2)];
const limit = median * 8;

const clean = deduped.map((o) => {
  const value = o.monetaryValue || 0;
  let valueFlag = null;
  if (value > limit) valueFlag = "Suspiciously high value";
  else if (o.status === "won" && value === 0) valueFlag = "Won deal with no value";
  return {
    id: o.id,
    name: o.name,
    source: (o.source || "").trim() || "Unknown source",
    stage: stageName[o.pipelineStageId],
    status: o.status,
    value,
    revenueValue: o.status === "won" && !valueFlag ? value : 0,
    valueFlag,
        createdAt: o.createdAt,
    lastStageChangeAt: o.lastStageChangeAt,
    lastStatusChangeAt: o.lastStatusChangeAt,
  };
});

// --- Safety check: nothing lost, nothing double counted ---
if (raw.length !== clean.length + excluded.length) {
  throw new Error("Numbers do not add up!");
}

// --- Save results (the raw folder stays private) ---
mkdirSync("raw", { recursive: true });
writeFileSync("raw/clean.json", JSON.stringify(clean, null, 2));
writeFileSync("raw/exclusions.json", JSON.stringify(excluded, null, 2));
writeFileSync(
  "raw/clean-meta.json",
  JSON.stringify(
    {
      rawCount: raw.length,
      cleanCount: clean.length,
      excludedByReason: count(excluded.map((e) => e.reason)),
      medianValue: median,
      valueLimit: limit,
      stageOrder,
    },
    null,
    2
  )
);

// --- Print a summary ---
console.log("\nRaw records:     ", raw.length);
console.log("Excluded:        ", excluded.length);
console.log("Clean records:   ", clean.length);
console.log("\nExcluded by reason:", count(excluded.map((e) => e.reason)));
console.log("\nMedian deal value:", median, "| flag limit:", limit);
console.log("\nFlagged values (kept, but revenue not counted):");
clean.filter((c) => c.valueFlag).forEach((c) =>
  console.log(`  - ${c.name} | ${c.stage} | ${c.status} | value ${c.value} | ${c.valueFlag}`)
);
console.log("\nStage | status in clean data:");
console.log(count(clean.map((c) => `${c.stage} | ${c.status}`)));
console.log("\nClean records by source:");
console.log(count(clean.map((c) => c.source)));
console.log("\nWon deals:", clean.filter((c) => c.status === "won").length,
  "| revenue counted:", clean.reduce((s, c) => s + c.revenueValue, 0));