# Data Engineering Interview Bank

Static, single-page dashboard of scenario-based data engineering interview questions with worked answers, code, and interviewer follow-ups. Everything lives in one file (`index.html`): no build step, no dependencies, no backend.

Live site: https://de-interview-dashboard.vercel.app

## What is inside

Questions are grouped into categories, all using the same ecommerce orders dataset so patterns carry across topics.

- **Core topics:** Spark, Delta Lake, Delta Live Tables, Snowflake performance, SQL on the order table, AI engineering
- **Architecture patterns:** answer framework; Lambda / Kappa, warehouse and Medallion recaps; AWS, Snowflake and lakehouse reference architectures; Redshift vs Postgres; batch vs streaming
- **Scenarios by type** (each shows the same problem across AWS, lakehouse, Snowflake and warehouse stacks, with interviewer follow-ups): ingestion and loading with fallback; late and slow data; backfill and backtracking; data quality; troubleshooting and incidents; hard scenarios to memorize (with a recall method and study plan)
- **Governance & security:** Unity Catalog (hierarchy, grants, row filters and column masks, external locations, lineage and audit system tables, Delta Sharing, Hive-to-UC migration); governance tool map across Databricks, Snowflake and AWS (Lake Formation, KMS, Macie); OpenLineage, DataHub and catalog tools; PII workflow; governance scenarios (policy as code, data mesh, audit requests)
- **Tools and skills:** AWS, Glue and Airflow; Databricks lakehouse (MERGE upserts, streaming tables, materialized views, medallion placement); Snowflake warehouse (stages, COPY INTO, Snowpipe, streams and tasks, dynamic tables); tool-by-problem cheat sheet
- **Practice:** mock interview prompt and answers worth memorising

Features: search across all questions, expand/collapse, per-question "Reviewed" checkboxes with a progress bar (saved in the browser's localStorage), copy buttons on code blocks, light and dark mode.

## Deploy on Vercel

1. Put these files in the **root** of the Git repo (`index.html`, `vercel.json`, `README.md`).
2. In Vercel, import the repo.
3. Framework Preset: **Other**. Build command: none. Output directory: the repo root (leave default).
4. Every push to `main` redeploys.

`vercel.json` enables clean URLs and adds two basic security headers. `index.html` at the root means the site is served at `/`.

## Edit the content

The questions are a JSON object named `DATA` inside the `<script>` block of `index.html`:

```
DATA = { intro: "<html>", cats: [ { id, name, group, items: [ { q: "question", a: "<html answer>", tag: "Hard" (optional) } ] } ] }
```

- `group` sets the heading in the sidebar and home tiles; `tag` shows a badge (Classic, Hard, Very hard, Memorize) and is searchable.
- Add a question: append `{ "q": "...", "a": "<p>...</p>" }` to a category's `items`.
- Add a category: add an object to `cats`, then add its `id` to the `COLORS` map and a matching `--c-<id>` colour variable in the `:root` CSS block.
- Answers are HTML. Code goes in `<pre><code class="language-sql">...</code></pre>`.

Product names and syntax in Databricks and Snowflake change between releases (for example Delta Live Tables is now called Lakeflow Spark Declarative Pipelines). Check against current docs before an interview.

## Local preview

Open `index.html` in a browser, or run `npx serve .` in this folder.

## Banking and cloud-platform categories

Seven categories sit at the top of the sidebar: "Banking (your experience)" (banking domain and data modeling, banking project stories) and "Cloud platforms" (AWS, Airflow and CI/CD, Azure, pipeline patterns, Azure vs AWS). Questions are prefixed BK, BS, AW, AF, AZ, PP and CL. Yellow `[your number: ...]` chips mark metrics to replace with your own real figures before an interview.
