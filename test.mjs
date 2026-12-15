process.loadEnvFile();

const BASE = "https://services.leadconnectorhq.com";
const { GHL_API_KEY, GHL_LOCATION_ID } = process.env;

if (!GHL_API_KEY || !GHL_LOCATION_ID) {
  console.log("Missing key or location ID in .env");
  process.exit(1);
}

async function get(path) {
  const res = await fetch(BASE + path, {
    headers: {
      Authorization: `Bearer ${GHL_API_KEY}`,
      Version: "2021-07-28",
      Accept: "application/json",
    },
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

const contacts = await get(`/contacts/?locationId=${GHL_LOCATION_ID}&limit=1`);
console.log("Contacts call status:", contacts.status, "| total contacts:", contacts.data.meta?.total);

const pipelines = await get(`/opportunities/pipelines?locationId=${GHL_LOCATION_ID}`);
console.log("Pipelines call status:", pipelines.status);
for (const p of pipelines.data.pipelines || []) {
  console.log(`- ${p.name}: ${p.stages.length} stages`);
}