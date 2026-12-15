import { readFileSync } from "node:fs";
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

const { pipelines } = await get(`/opportunities/pipelines?locationId=${GHL_LOCATION_ID}`);
const pipeline = pipelines.find((p) => p.name === "Sales Pipeline");
const stageName = Object.fromEntries(pipeline.stages.map((s) => [s.id, s.name]));
const opps = JSON.parse(readFileSync("raw/opportunities.json", "utf8"));

const count = (arr) => arr.reduce((m, k) => ((m[k] = (m[k] || 0) + 1), m), {});
const tagsOf = (o) => (o.contact?.tags || []).slice().sort().join(" + ") || "(no tags)";
const line = (o) =>
  `  - ${o.name} | ${stageName[o.pipelineStageId]} | ${o.status} | value ${o.monetaryValue} | ${o.source || "(empty)"} | ${o.createdAt?.slice(0, 10)} | ${o.contact?.email?.split("@")[1] || "no email"} | tags: ${tagsOf(o)}`;

console.log("\n1) TAG GROUPS");
const tg = {};
for (const o of opps) (tg[tagsOf(o)] ||= []).push(o);
for (const [tags, list] of Object.entries(tg)) {
  console.log(`  [${tags}] -> ${list.length} records`);
  console.log("     status: ", JSON.stringify(count(list.map((o) => o.status))));
  console.log("     created:", JSON.stringify(count(list.map((o) => o.createdAt?.slice(0, 7)))));
}

console.log("\n2) RECORDS WITHOUT THE dash-project TAG");
const odd = opps.filter((o) => !(o.contact?.tags || []).includes("dash-project"));
console.log(`  total: ${odd.length}`);
odd.slice(0, 40).forEach((o) => console.log(line(o)));

console.log("\n3) NAMES NOT LIKE 'Company - Person'");
opps.filter((o) => !/^.+ - .+$/.test(o.name || "")).forEach((o) => console.log(line(o)));

console.log("\n4) DUPLICATES BY NAME");
const norm = (s) => (s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const dupBy = (fn) => {
  const g = {};
  for (const o of opps) { const k = fn(o); if (k) (g[k] ||= []).push(o); }
  return Object.values(g).filter((a) => a.length > 1);
};
const dn = dupBy((o) => norm(o.name));
const dc = dupBy((o) => norm(o.contact?.name));
console.log(`  same opportunity name: ${dn.length} groups, ${dn.flat().length} records`);
console.log(`  same contact name:     ${dc.length} groups, ${dc.flat().length} records`);
[...dn, ...dc].slice(0, 5).forEach((g) => { g.forEach((o) => console.log(line(o))); console.log("  ---"); });
console.log(`  records with a phone number: ${opps.filter((o) => o.contact?.phone).length} of ${opps.length}`);

console.log("\n5) MOST COMMON DEAL VALUES");
Object.entries(count(opps.map((o) => o.monetaryValue ?? 0)))
  .sort((a, b) => b[1] - a[1]).slice(0, 8)
  .forEach(([v, n]) => console.log(`  value ${v}: ${n} deals`));

console.log("\n6) WON BUT NOT IN THE CLOSED STAGE");
opps.filter((o) => o.status === "won" && stageName[o.pipelineStageId] !== "Closed")
  .forEach((o) => console.log(line(o)));

console.log("\n7) WON WITH NO VALUE");
opps.filter((o) => o.status === "won" && !o.monetaryValue).forEach((o) => console.log(line(o)));

console.log("\n8) CREATED IN OCTOBER");
opps.filter((o) => o.createdAt?.startsWith("2026-10")).forEach((o) => console.log(line(o)));