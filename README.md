# Clinical Medicine — PHCEP

Primary Health Care Electronic Program (PHCEP) for Taiwan Core IG ICD-10 & NHI reference.

For PHCEP clinicians, operators, and deployers, use the
[PHCEP Operations Workbook](PHCEP/WORKBOOK.md). It contains the approved use cases,
role-based quick start, component map, secret/property inventory, deployment
checklists, troubleshooting, rotation, and Spring Boot rollout plan. Credential
values are not stored in the workbook.

The unified PHCEP landing page now links existing clinical, education, LINE,
screenshot and future module workspaces from one entry. Review the
[PHCEP Portal Roadmap](PHCEP/PORTAL_ROADMAP.md) before enabling screenshot-to-LINE,
community, telemedicine, Edge AI, microwave-radar or payment integration.

## 🌐 GitHub Page

**Live site:** [https://dreamcheap2000.github.io/Clinical-Medicine/](https://dreamcheap2000.github.io/Clinical-Medicine/)

## 📐 Framework

The GitHub Page is a single-page application (SPA) built with vanilla HTML / CSS / JavaScript — no build step or framework dependency. All data is embedded as static JSON files served directly by GitHub Pages.

### Public-first navigation

| Entry | Description |
|-------|-------------|
| 🏠 首頁 | Public PHCEP landing page with the LINE OA as the primary communication action |
| 💬 LINE 官方帳號 | Opens `https://lin.ee/UMzVQIl`; no token or contact data is stored on GitHub Pages |
| 📚 衛教資源 | Patient education resources (FastSR-powered search) |
| 📖 參考資料 | Public clinical references |
| 專業工具 | Collapsed secondary navigation for stroke, NHI, ICD, reimbursement and settings |
| 💊 藥品給付規定 | NHI drug coverage rules |
| ICD-10-CM (診斷) | ICD-10-CM 2023 Chinese diagnosis codes |
| 💰 NHI支付標準 | NHI payment standard codes (181st ed.) |
| ICD-10-PCS (處置) | ICD-10-PCS procedure codes |
| 🔩 特材給付 | Special materials coverage |
| 🩺 治療流程 | Clinical workflow diagrams ([EVT](PHCEP/workflow/README.md) — acute stroke thrombectomy) |
| ⚙️ 設定 | Settings & keyboard shortcuts |

The public page does not take patient records, images, credentials or payments.
The LINE OA, Render webhook and canonical Apps Script/Google Sheet remain
separate controlled services. The screenshot notebook opens from the canonical
Sheet, saves only inside the approved Drive tree, and can append file links to a
LINE reply draft; an HCP must still review and explicitly send that draft.

### 📚 衛教資源 — FastSR Framework

The patient education tab uses a **FastSR** (Fast Structured Retrieval) system, inspired by the EBM-NLP PICO framework adapted to clinical SOAP format.

#### Data schema (v2.0)

Each education entry contains:

| Field | Description |
|-------|-------------|
| `title` | Auto-extracted or manual entry title |
| `source_url` | Source URL(s); multiple URLs shown as an expandable list |
| `tags` | Keywords for fast filtering |
| `fastsr.S/O/A/P` | Sentences classified into SOAP sections for semantic search |
| `versions.simple_zh` | Patient-friendly Traditional Chinese |
| `versions.professional_zh` | Medical-professional Traditional Chinese |
| `versions.english` | English version |

#### Search optimization

- **FastSR 3-Prototype Scoring**: Every query is scored against three prototype representations per entry, and the total match score (0–100%) is decomposed into three proportional contributions that sum to 100%:
  - **Global (G%)** — `blue bar`: query-token recall against the full document's bag-of-words vocabulary (Protocon)
  - **Semantic (S%)** — `amber bar`: query-token recall against domain-specific medical vocabulary present in the entry (Protosem)
  - **Fragment (F%)** — `green bar`: maximum per-sentence query-token recall across all SOAP sentences (Protofrag)
- **Title boost**: +50 points added when query tokens match the entry title.
- **SOAP section pills**: shown in section-filter mode (S/O/A/P buttons) to indicate which section matched.
- **Search mode filter**: Users can restrict search to a single SOAP section (S / O / A / P).
- **Search history**: Last 50 queries persisted per tab; auto-saved after 10 seconds of no change.

#### GitHub Actions auto-translation (GitHub Models AI)

When a `.docx`, `.txt`, or `.xlsx` file is pushed to `Patient education/`:

1. Content is treated as the **professional version** (`professional_zh` or `english` depending on detected language); `.xlsx` workbooks are rendered as categorized HTML tables.
2. The **GitHub Models API** (`https://models.inference.ai.azure.com`, default model `gpt-4o-mini` — see [GitHub Models docs](https://docs.github.com/en/github-models) for available model names) is called using the built-in `GITHUB_TOKEN` — **no external secrets required**.
3. FastSR auto-classifies sentences into S/O/A/P structure.
4. **Three prototype representations** are pre-computed and stored in the JSON for fast client-side scoring.
5. URLs in the text are extracted and stored in `source_url`.
6. The entry is merged into `PHCEP/data/edu/patient_edu_data.json` and committed automatically.

#### How the automation pipeline works — step by step

```
Push .docx → GitHub Actions trigger → build_edu_data.py
                                           │
                          ┌────────────────┴────────────────────┐
                          ▼                                      ▼
              mammoth: .docx → HTML                 .meta.json sidecar
              (style_map: H1/H2/H3)                 (source_urls, tags, title)
                          │                                      │
                          └────────────────┬────────────────────┘
                                           ▼
                             translate_edu.process_document()
                                           │
                          ┌────────────────┼────────────────────┐
                          ▼                ▼                     ▼
                   AI FastSR          AI Translation         URL extraction
               (ai_classify_fastsr)   simple_zh ←→ en    (from plain text)
               classify into S/O/A/P  if any version         source_url,
               ~5 items per section   is missing/empty        source_urls
                          │
                          ▼ (fallback if AI unavailable)
                   build_fastsr()        ← keyword-based classifier
                          │
                          └──────────────┬─────────────────────┘
                                         ▼
                   validate_edu_translations.py (QA gate for zh fields)
                    - fails CI on long English sentence blocks in
                      simple_zh / professional_zh
                                         │
                                         ▼
                          Compute 3 prototypes (global/semantic/fragment)
                          for FastSR client-side scoring
                                         │
                                         ▼
                          Merge with existing entries (preserve manual entries)
                                         │
                                         ▼
                          Write patient_edu_data.json → git commit → push
```

**Trigger**: `.github/workflows/update-edu-data.yml` — fires on `push` to `main` when `Patient education/**` changes, or manually via `workflow_dispatch`.

**Sidecar metadata** (optional): Place `<filename>.meta.json` next to the source file to supply metadata that the pipeline cannot reliably extract from the document body. Section markers may use `@`, `#`, or `&` in the source document and are normalized by the pipeline:

```json
{
  "source_urls": ["https://...", "https://..."],
  "tags": ["TAME", "慢性疼痛"],
  "title": "optional title override",
  "ignore": false,
  "sections": [
    { "marker": "@1", "title": "split article title", "tags": ["optional", "tags"] }
  ]
}
```

- Set `"ignore": true` for helper exports or working notes kept in `Patient education/` that should **not** become site articles.
- A single multi-section upload can expand into many entries; for example, the `20260529.docx`, `20260610.docx`, and `20260613.docx` batch produces 14 split articles.

**What to do when the pipeline output is insufficient:**
1. Review the pipeline-generated entry in the live site (衛教資源 tab → search by title).
2. If workflow fails at translation QA, revise Chinese content first (avoid raw English paragraph carry-over), then rerun.
3. Edit `PHCEP/data/edu/patient_edu_data.json` directly to replace `simple_zh`, `professional_zh`, `english`, and `fastsr` with carefully authored content.
4. The pipeline **preserves manually-crafted entries** (those without `source_file`) on subsequent runs — they will not be overwritten.
5. To override a docx-sourced entry permanently, remove its `source_file` field after manual editing.

### Key features

- Dark / light mode toggle (persisted in `localStorage`)
- Full-text ICD-10-CM & ICD-10-PCS code search (Chinese + English)
- NHI payment standard lookup (181st edition, 115.04.01)
- Special materials (特材) coverage viewer
- EVT acute stroke thrombectomy workflow diagrams
- Keyboard shortcuts: **Alt/Option + 1–7** to switch tabs; **Shift + 0** (治療流程), **Shift + -** (設定); **Alt/Option + ↑/↓** to scroll; **Cmd/Ctrl + ↑/↓** to jump to top/bottom

### Repository layout

```
Clinical-Medicine/
├── PHCEP/                  ← main SPA (GitHub Pages root)
│   ├── index.html
│   ├── app.js
│   ├── style.css
│   ├── data/               ← ICD & NHI JSON data
│   │   └── edu/
│   │       └── patient_edu_data.json  ← v2 FastSR education entries
│   ├── workflow/           ← clinical workflow images
│   │   ├── README.md       ← EVT flowchart display page
│   │   ├── EVT_Flowchart_01.png
│   │   └── EVT_Flowchart_02.png
│   └── *.xlsx / *.pdf      ← ICD / NHI reference files
├── Patient education/      ← upload .docx/.txt here; CI auto-translates & updates JSON
├── .github/
│   ├── scripts/
│   │   ├── build_edu_data.py        ← AI-powered v2 entry builder
│   │   └── translate_edu.py         ← (imported by build_edu_data.py)
│   └── workflows/
│       ├── update-edu-data.yml      ← triggers on Patient education/ push
│       └── deploy-pages.yml         ← deploys PHCEP/ to GitHub Pages
└── Report/                 ← reports
```

## Stroke rehab calibration note

The stroke rehab report now includes a tracked calibration-provenance disclosure:

- `Report/stroke_rehab_calibration_provenance.md`
- `Report/data/stroke_rehab_calibration_provenance.json`

Those files document the exact checked-in prediction path, clarify that only two stroke-rehab equations are implemented in source, and explicitly disclose that the repository does not currently contain the patient-level calibration plot inputs needed to reproduce previously discussed five-entry calibration intercepts or weighted observed-versus-predicted mean comparisons.
