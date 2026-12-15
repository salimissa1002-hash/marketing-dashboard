# Marketing Performance Dashboard

A web dashboard that shows an agency owner which lead sources deserve next month's budget. It reads the agency's leads and Sales Pipeline from GoHighLevel (GHL), cleans the data, and shows volume, pipeline, conversion and revenue, always split by source.

**Live dashboard:** https://marketing-dashboard-chi-six.vercel.app/

## How it works

1. `explore.mjs` downloads the Sales Pipeline opportunities from the GHL API (read only) into a private `raw/` folder.
2. `clean.mjs` removes records that do not belong and saves an exclusion log.
3. `build-data.mjs` calculates every number per source, runs 30 consistency checks, and writes `public/data.json`. If a check fails, it stops and saves nothing.
4. `public/index.html` reads `data.json` and draws the page. It is a single static page (Apache ECharts for charts).
5. A GitHub Action (`.github/workflows/refresh.yml`) repeats steps 1 to 3 every day at 04:07 UTC and commits the new `data.json`. Vercel republishes the page automatically.

To run it locally: put `GHL_API_KEY` and `GHL_LOCATION_ID` in a `.env` file, then run `node explore.mjs`, `node clean.mjs`, `node build-data.mjs` and `node serve.mjs`, and open `http://localhost:3000`.

## Decisions and why

**Stack and hosting**
- Plain Node.js scripts plus one static HTML page: simple, free, and easy for anyone to read.
- Scheduled daily refresh instead of live: the owner checks on Monday mornings, so daily data is enough, the API key stays hidden on the server side, and the page loads instantly. The page shows its last updated date.
- Hosting on Vercel (free), fed by GitHub: every new commit is published automatically.
- The API key lives only in a local `.env` file and in GitHub secrets. It is never in the page, the repo or the live site.
- The scripts only read from GHL (GET requests). Nothing in the shared sandbox is created, edited or deleted.

**Choosing the agency's records (the sandbox is shared)**
- Only the pipeline named "Sales Pipeline" (8 stages) is used. The other 31 pipelines belong to other students.
- Inside it, only records tagged `dash-project` are kept. The agency's leads all carry that tag.

**Exclusions: 238 records found, 34 removed, 204 clean**
- 32 demo/sandbox records removed: created in one bulk batch, all placed in the Disqualified stage with contradicting statuses (4 were marked won).
- 1 test lead removed (`TEST - LeadPulse Website Inquiry`, tagged as a test).
- 1 record removed that is not the agency's: no tag, a different kind of email, no source, no company name.
- Duplicates (same contact name or email): the rule keeps the earliest record. It found 0 left, because the duplicates were all in the demo records.
- Records with an unknown stage would be removed. None were found.
- Each removed record is logged privately with its reason, and the dashboard shows the counts per reason.

**Values and sources**
- Deals worth more than 8 times the median (58,000, the median being 7,250) are kept as leads, but their value is not counted in revenue. Six deals are worth exactly 145,000, which looks like an entry error. Two of them are won deals and are listed on the page.
- One won deal has value 0. It is counted as closed with revenue 0 and flagged.
- A missing source would be shown as "Unknown source" and never dropped. None were found in the clean data.
- Revenue counts won deals only.

**Funnel and metrics**
- GHL only shows where a lead is now, not where it has been, so the funnel is derived from the current stage:
  - Lead = every clean record.
  - Qualified = every lead not in Disqualified.
  - Call booked = leads in Booked call, Follow Up, No Show, Cancelled or Closed.
  - Closed = leads in Closed (these match the won deals exactly).
- Lost leads count only as Lead and Qualified, because we cannot tell how far they got.
- Conversion = a step divided by the previous step. Revenue per lead = total revenue divided by all leads of that source.
- Every metric is calculated per source. There is no single blended total.

**Consistency**
- Stage counts must add up to each source's lead count, sources must add up to the clean total, and revenue by source must add up to total revenue. 30 checks run on every build, and the page also re-checks the selected period.

**Layout and budget advice**
- The page follows the owner's reading order: volume, pipeline, conversion, revenue, budget, data quality, lead details.
- No pie charts. One fixed color per source across all charts.
- There is no ad spend data, so cost per lead and ROI are not shown. Budget advice compares each source's revenue per lead with the average. A source with a large uncounted won deal is marked "Check first" instead of "reduce".
- A Period selector and a "Compare with" selector are included. Months appear automatically when new leads arrive, and each source is compared with itself in the other month.
- The public page shows lead names (made-up sandbox data) but never emails or phone numbers.

## Limits to know

- All 204 clean leads were created on one day (4 Sept 2026), so there is only one month of data to show for now.
- Each source has only 16 to 30 leads, so small differences between sources can be chance.