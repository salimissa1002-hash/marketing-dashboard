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
const print = (obj, n = 40) =>
  Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, n)
    .forEach(([k, v]) => console.log(`  ${k}: ${v}`));
const line = (o) =>
  `  - ${o.name} | ${stageName[o.pipelineStageId]} | ${o.status} | value ${o.monetaryValue} | ${o.source || "(empty)"}`;

console.log("\n1) STAGE vs STATUS");
print(count(opps.map((o) => `${stageName[o.pipelineStageId]} | ${o.status}`)));

console.log("\n2) DUPLICATES");
const groups = (keyFn) => {
  const g = {};
  for (const o of opps) { const k = keyFn(o); if (k) (g[k] ||= []).push(o); }
  return Object.values(g).filter((a) => a.length > 1);
};
const byContact = groups((o) => o.contactId);
const byEmail = groups((o) => o.contact?.email?.trim().toLowerCase());
const byPhone = groups((o) => o.contact?.phone?.replace(/\D/g, ""));
console.log(`  same contact: ${byContact.length} groups, ${byContact.flat().length} records`);
console.log(`  same email:   ${byEmail.length} groups, ${byEmail.flat().length} records`);
console.log(`  same phone:   ${byPhone.length} groups, ${byPhone.flat().length} records`);
console.log("  examples:");
(byEmail[0] || byPhone[0] || byContact[0] || []).forEach((o) => console.log(line(o)));

console.log("\n3) TEST / INTERNAL RECORDS");
const testRe = /test|demo|sample|dummy|fake|internal|asdf|example\.com/i;
const tests = opps.filter((o) =>
  testRe.test([o.name, o.contact?.name, o.contact?.email, o.contact?.companyName].join(" "))
);
console.log(`  suspicious: ${tests.length}`);
tests.slice(0, 15).forEach((o) => console.log(line(o)));

console.log("\n4) OTHER STUDENTS' RECORDS (initials prefixes)");
const prefixRe = /^[A-Za-z]{2,3}\s*[-–|_:]\s*/;
const pre = opps.map((o) => (o.name || "").match(prefixRe)?.[0].trim()).filter(Boolean);
console.log(`  names starting with a prefix: ${pre.length}`);
print(count(pre), 15);
console.log("  email domains:");
print(count(opps.map((o) => o.contact?.email?.split("@")[1] || "(no email)")), 10);
console.log("  tags:");
print(count(opps.flatMap((o) => o.contact?.tags || [])), 15);

console.log("\n5) DEAL VALUES");
const vals = opps.map((o) => o.monetaryValue ?? 0);
const median = [...vals].sort((a, b) => a - b)[Math.floor(vals.length / 2)];
console.log(`  median: ${median}`);
console.log(`  negative values: ${vals.filter((v) => v < 0).length}`);
console.log("  zero or empty, by status:");
print(count(opps.filter((o) => !o.monetaryValue).map((o) => o.status)));
console.log("  10 biggest:");
[...opps].sort((a, b) => (b.monetaryValue ?? 0) - (a.monetaryValue ?? 0)).slice(0, 10)
  .forEach((o) => console.log(line(o)));

console.log("\n6) SOURCE NAME VARIANTS");
const norm = (s) => (s || "(empty)").toLowerCase().replace(/[^a-z]/g, "");
const sg = {};
for (const o of opps) (sg[norm(o.source)] ||= new Set()).add(o.source || "(empty)");
Object.values(sg).forEach((s) => console.log("  " + [...s].join("  ~  ")));

console.log("\n7) CREATED PER MONTH");
print(count(opps.map((o) => o.createdAt?.slice(0, 7))));

console.log("\n8) SAMPLE NAMES");
opps.slice(0, 8).forEach((o) => console.log("  " + o.name));