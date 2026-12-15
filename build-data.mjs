import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const clean = JSON.parse(readFileSync("raw/clean.json", "utf8"));
const meta = JSON.parse(readFileSync("raw/clean-meta.json", "utf8"));
const stageOrder = meta.stageOrder;

// Funnel logic: which stages mean "a call was booked"
const BOOKED = new Set(["Booked call", "Follow Up", "No Show", "Cancelled", "Closed"]);
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);

// --- Numbers per source ---
const sources = [...new Set(clean.map((c) => c.source))];
const bySource = sources.map((source) => {
  const rows = clean.filter((c) => c.source === source);
  const stages = Object.fromEntries(
    stageOrder.map((s) => [s, rows.filter((r) => r.stage === s).length])
  );
  const leads = rows.length;
  const qualified = rows.filter((r) => r.stage !== "Disqualified").length;
  const booked = rows.filter((r) => BOOKED.has(r.stage)).length;
  const closed = rows.filter((r) => r.stage === "Closed").length;
  const won = rows.filter((r) => r.status === "won").length;
  const revenue = rows.reduce((sum, r) => sum + r.revenueValue, 0);
  const uncountedValue = rows
    .filter((r) => r.status === "won" && r.valueFlag === "Suspiciously high value")
    .reduce((sum, r) => sum + r.value, 0);

  return {
    source,
    leads,
    stages,
    funnel: { leads, qualified, booked, closed },
    conversion: {
      leadToQualified: pct(qualified, leads),
      qualifiedToBooked: pct(booked, qualified),
      bookedToClosed: pct(closed, booked),
      leadToClosed: pct(closed, leads),
    },
    won,
    revenue,
    revenuePerLead: leads ? Math.round(revenue / leads) : 0,
    uncountedValue,
    flaggedDeals: rows.filter((r) => r.valueFlag).length,
  };
});
bySource.sort((a, b) => b.revenue - a.revenue);

// --- Lead details table (no emails, no phones) ---
const leadsTable = clean
  .map((c) => ({
    name: c.name,
    source: c.source,
    stage: c.stage,
    status: c.status,
    value: c.value,
    valueFlag: c.valueFlag,
    revenueValue: c.revenueValue,
    createdAt: c.createdAt,
    lastStageChangeAt: c.lastStageChangeAt,
  }))
  .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));

// --- Consistency checks (the build stops if one fails) ---
const checks = [];
const check = (name, pass) => checks.push({ name, pass });

for (const s of bySource) {
  const stageSum = Object.values(s.stages).reduce((a, b) => a + b, 0);
  check(`${s.source}: stage counts add up to its leads (${stageSum} = ${s.leads})`, stageSum === s.leads);
  check(
    `${s.source}: funnel never grows from step to step`,
    s.funnel.leads >= s.funnel.qualified &&
      s.funnel.qualified >= s.funnel.booked &&
      s.funnel.booked >= s.funnel.closed
  );
  check(`${s.source}: closed stage matches won deals`, s.funnel.closed === s.won);
}
const totalLeads = bySource.reduce((a, s) => a + s.leads, 0);
check(`All sources add up to the clean total (${totalLeads} = ${meta.cleanCount})`, totalLeads === meta.cleanCount);
check(`Lead table has every clean record (${leadsTable.length})`, leadsTable.length === meta.cleanCount);
const totalRevenue = bySource.reduce((a, s) => a + s.revenue, 0);
check(`Revenue by source adds up to total revenue (${totalRevenue})`,
  totalRevenue === clean.reduce((a, c) => a + c.revenueValue, 0));

const failed = checks.filter((c) => !c.pass);
if (failed.length) {
  console.log("CHECKS FAILED:");
  failed.forEach((c) => console.log("  ✗", c.name));
  process.exit(1);
}

// --- Save the public data file ---
const dates = clean.map((c) => c.createdAt).filter(Boolean).sort();
const output = {
  generatedAt: new Date().toISOString(),
  period: { from: dates[0], to: dates.at(-1) },
  stageOrder,
  totals: {
    leads: totalLeads,
    won: bySource.reduce((a, s) => a + s.won, 0),
    revenue: totalRevenue,
  },
  dataQuality: {
    rawRecords: meta.rawCount,
    cleanRecords: meta.cleanCount,
    removedByReason: meta.excludedByReason,
    medianDealValue: meta.medianValue,
    valueLimit: meta.valueLimit,
    flaggedDeals: clean.filter((c) => c.valueFlag).length,
    uncountedValue: bySource.reduce((a, s) => a + s.uncountedValue, 0),
  },
  bySource,
  leads: leadsTable,
  checks: checks.map((c) => c.name),
};

mkdirSync("public", { recursive: true });
writeFileSync("public/data.json", JSON.stringify(output, null, 2));

// --- Print a summary ---
console.log(`\n✓ All ${checks.length} checks passed.\n`);
console.table(
  bySource.map((s) => ({
    source: s.source,
    leads: s.leads,
    qualified: s.funnel.qualified,
    booked: s.funnel.booked,
    closed: s.funnel.closed,
    "lead→closed %": s.conversion.leadToClosed,
    revenue: s.revenue,
    "revenue/lead": s.revenuePerLead,
  }))
);
console.log("Total leads:", totalLeads, "| won:", output.totals.won, "| revenue:", totalRevenue);
console.log("Saved: public/data.json");