# Screenshot Drop (owner only)

A separate standalone Apps Script web app: no Sheets binding, no clinical menu,
no Render URL, no LINE token, no webhook, and no triggers. It uploads only to the
approved LINE folder, or any live descendant group subfolder.

## Prepare the app

From the repository root:

```powershell
node .\PHCEP\screenshot-drop\build.cjs
```

The generated `.build` directory contains exactly eight application files and
a clasp allowlist. Shared screenshot, canvas-format and draft-service sources
live under `../apps-script/`; the standalone authentication/locking adapter
replaces only the spreadsheet adapter. Edit source files, not generated copies.

After changing `CanvasWorkspace.js` or `../apps-script/CanvasFormat.gs`, synchronize
the embedded canonical browser canvas before building:

```powershell
node .\PHCEP\screenshot-drop\build.cjs --sync
```

## First deployment (new project, not the LINE webhook)

1. Create a **new standalone project** at https://script.google.com/ named
   **Screenshot Drop — LINE**. Do not use the existing LINE webhook project.
   If a dedicated Screenshot Drop project has already been created, reuse it.
2. Copy the generated `Code.gs`, `ScreenshotAI.gs`, `ScreenshotMemory.gs`, `ScreenshotDrafts.gs`,
   `CanvasFormat.gs`, `Screenshots.gs`, `ScreenshotInbox.html`, and
   `appsscript.json` into it. Enable manifest visibility in Project Settings to
   edit `appsscript.json`.
   Replace the default script (often named `程式碼.gs`) with `Code.gs`; do not
   append to its sample function. Create `Screenshots` as a script file and
   `ScreenshotInbox` as an HTML file (the editor adds the extensions). Replace
   any partially uploaded contents, rather than adding duplicate files. Before
   deploying, confirm these are the only eight files and save successfully with
   no syntax errors.
3. In **Project Settings → Script Properties**, add `SCREENSHOT_OWNER_EMAIL` with
   your Google sign-in email. This is the only required property for uploading. Do not copy
   tokens, spreadsheet IDs, CDR/VITALS configuration or other webhook properties.
4. Choose **Deploy → New deployment → Web app**:
   - Execute as: **User accessing the web app**.
   - Who has access: **Only myself**.
   - Authorize the requested Google Drive, Sheets, email identity and external-request
     access using the owner account. Existing users must approve the new
     Sheets scope when updating to the memory-enabled version.
     The manifest enables the advanced Sheets v4 service for literal `RAW` writes.
     For a default Apps Script Cloud project this enables the API automatically;
     for a standard Cloud project, enable the Google Sheets API there as well.
5. Open the resulting `/exec` URL with that same account and bookmark it. It is
   separate from the LINE webhook URL: **do not change Render**.

Owner-only access is enforced by both the deployment and every upload/group RPC.
Blank/unavailable/mismatched user identity is rejected. An authorization error
does not silently fall back to running as a deployment owner or another user.
Apps Script needs Drive scope to use the existing destination folder; the
application itself restricts save destinations to LINE and its descendants.

For clasp updates, first create a `.build/.clasp.json` containing the **new**
project's script ID as both `scriptId` and `screenshotDropProject`, with
`rootDir` set to `"."`. The duplicate ID is an explicit confirmation that this
is a dedicated uploader; never use the LINE webhook ID. Rebuild, review
`clasp status`, then push from `.build`. Update the **existing** uploader
deployment to the new version to keep your bookmarked URL. The build refuses an
unconfirmed project configuration or unrelated output files.

## Everyday workflow

Keep the uploader in a pinned browser tab/window. Chrome/Edge may also offer
**Install page as app** or **Create shortcut → Open as window**; availability
depends on browser policy. A normal bookmark works regardless.

## Canonical PHCEP Sheet integration: queue a screenshot to a LINE draft

The dedicated owner-only app remains a Drive-only workspace. To use the reviewed
Screenshot → LINE path, open the **canonical PHCEP spreadsheet** and choose
`⚡ 臨床指令 → 🖼️ 開啟截圖／LINE 草稿工作區`. The shared ScreenshotInbox
detects the canonical Sheet and enables the `加入 PHCEP LINE 對話草稿` panel.
The editor is the same notebook canvas in both deployments; the canonical Sheet
adds trusted conversation targets, while the standalone app remains Drive-only.

After saving:

1. Select one or more saved items with **加入 LINE 草稿**.
2. Select the exact recent conversation target and click **加入 I 欄草稿**.
3. PHCEP verifies the target, revalidates Drive ancestry, and appends the file
   name/link to the selected conversation's I-column draft. It never sends.
4. Return to `LINE對話`, review the draft, recipient, file access and clinical
   content, then use the existing explicit confirmation/outbox workflow.

The standalone web app does not receive a LINE token, spreadsheet target,
recipient list or `LINE對話` write scope. It continues to save files only.
Google Drive sharing is never changed by queueing a draft.

The portal's **截圖 → LINE 草稿** module provides one entry point but does not
store a deployment URL in GitHub. Configure the approved PHCEP Sheet and
Screenshot Drop Apps Script launch URLs locally under PHCEP Settings.

1. **Ctrl+V** a screenshot or plain text into the workspace. Image names are
   automatically focused; pastes inside text inputs retain native behavior.
2. Optionally use **從 Drive 選取** for PNG/JPEG, Google documents, Google
   drawings or TXT in LINE and any descendant folder. Imports are read-only.
3. Choose **辨識／改寫文字** or **實際改圖**, select a model, and send an
   instruction. AI can operate on unsaved clipboard images/text; no upload is
   required first.
4. Inspect the small result preview (click images to enlarge) and explicitly
   **加入文字素材** or **加入圖片素材**. Original cards remain unchanged.
5. Each image/text card has independent **AI / 複製 / 另存** checkboxes,
   a LINE destination, and (for text) a Google document/TXT format. Batch-select
   checkboxes, apply the batch destination or create a group inside it, then
   **確認另存勾選素材** (Ctrl+Enter). Group saving means separate files in one
   folder, not a merged PDF. Image-result adoption deselects original saves.
6. **複製勾選素材** preserves selected text order. Images/mixed content use
   HTML clipboard content; the receiving app must support rich text and embedded
   images. A single PNG also supplies native PNG clipboard data. Unsupported
   browser permissions/formats produce an explicit error; no files are saved.

The materials panel stays expanded: edit each filename beside its preview and
tick **另存** only for the items to save. Canvas selection is independent of
these save checkboxes. Named uploads retain their original stem; the app does
not invent a descriptive name or automatically add a modified-version suffix.
Existing generic names such as `image` or `synthetic` are not retroactively
renamed. After saving, edit the card's filename and click **更新 Drive 檔名**.
This changes that same file's name, not its contents, ID, sharing or folder.
Concurrent external renames are rejected instead of overwritten.

Use the **搜尋圖片／文字檔** panel for saved PNG/JPEG and text sources anywhere
under LINE. Search matches every space-separated word against filename and folder
path, regardless of word order; it does not search image pixels or OCR content.
Use **重新整理** after external Drive edits to bypass the short-lived catalogue
cache. The editable-canvas picker searches canvas JSON only, not individual PNGs.

For tables, select a table and double-click to edit, then click the target cell.
The row/column buttons insert below/right or delete that cell's row/column; the
hint identifies the target. Without an active cell they target the last row/column.
For hyperlinks, select text in an editable text box (or select the whole text
box), enter its URL and use **套用超連結**. Ctrl+click opens the link.

All pastes append cards in the same materials area. Pasting within an input or
text editor stays native. URLs remain editable text until **讀取為素材** is
clicked; no automatic fetching or AI request occurs. Drive URLs can import any
supported file readable under the owner's existing authorization, including
sources outside LINE. Saves are still limited to LINE descendants.
Public HTML/text fetching is limited to approved OpenEvidence, Google developer,
PubMed/PMC, CDC, WHO and NICE hosts, without cookies, login credentials or
redirects. Unknown sites, auth/JavaScript/anti-bot shells, and non-text responses
fail with manual-paste guidance. NotebookLM shared pages are not directly read:
paste authorized text/screenshots or an exported Drive document. Successful
website imports are capped at 12000 characters with a visible truncation notice.

## Editable canvas and sketches

The canonical PHCEP dialog and standalone build share a OneNote-style
**content-sized canvas**
(format v2). The board starts at the visible area, grows automatically when an
object is dragged past any edge — left/top space is prepended and the view
scrolls to compensate — up to 6000 × 6000 px, and shrinks back around the
content when objects move inward. Ctrl+wheel, pinch or the zoom buttons zoom
(20–300 %); **符合** zooms to fit.

Interaction:
- Drag an object from **anywhere** on it to move it; resize from any of the four
  corners (images keep their aspect ratio unless Shift is held). Drag blank space
  to marquee-select; Shift/Ctrl+click adds to the selection. On touch screens one
  finger pans and two fingers pinch (resizing the selected object or zooming).
- Double-click (or Enter) edits; Esc leaves editing. Ctrl+Z/Y undo/redo (30
  steps), Ctrl+A selects all, Ctrl+D duplicates, Delete removes, arrows nudge
  (Alt+arrows resize, Shift for larger steps).
- **文字** and **便利貼** are rich text: font family/size, bold, italic,
  underline, strikethrough, text and highlight colour, alignment, bullet/numbered
  lists, **checklists** (click the box to tick) and http(s) **hyperlinks**
  (Ctrl+click opens in a new tab). With an object selected but not in editing
  mode, formatting applies to all of its text.
- **表格** inserts an editable table; add/remove rows (≤ 30) and columns (≤ 12)
  at the current cell. **＋圖形** inserts rectangles, rounded rectangles,
  ellipses, lines and arrows with stroke/fill colour and width; **換向** cycles
  line direction.
- **裁切** drags a keep-area on one image (repeatable, non-destructive);
  **重設裁切** restores the full picture. ⤒ ↑ ↓ ⤓ change the layer order.

**畫筆** records vector strokes; **橡皮擦** removes a whole intersecting stroke.
Adding/removing materials clears undo history. Limits: 300 objects, 40 images
(5 MB each, 25 MB total), 1000 strokes / 50000 points.
**→ PNG 素材** turns the selection (or, with nothing selected, the ink alone as
a transparent PNG) into a new material for individual copy/save/AI use; the
originals stay on the canvas. Drawing itself never sends anything to AI.

**另存到 LINE / Canvas** always saves two new files into the **LINE / Canvas**
subfolder (created on first save): `<name>.phcep-canvas.json` and
`<name>.png`. Both are cropped to the content plus a 24 px margin. They include
**all** objects and ink, independently of the individual AI/copy/save
checkboxes. JSON preserves image bytes, crop, rich text, tables, shapes, order,
geometry and vector ink; PNG is a flattened view. JSON supports up to 36 MB.
Both files inherit folder access and may be publicly readable; no permissions
are changed. No prompts/history/API keys are included. If PNG creation fails
after JSON creation, an explicit partial/uncertain error instructs checking
Drive first. **下載** saves a local JSON copy only.

The canvas search box lists every `.phcep-canvas.json` inside LINE (any
subfolder) by name, with a folder filter, 20 results per page and an
**開啟資料夾** link to LINE / Canvas; click a result to open it. **本機開啟** and
**以 ID／網址開啟** remain available. Files outside LINE are refused. Imported
structure, links, fonts and image decoding are checked before replacing current
work; replacement requires confirmation when work is present. Version-1 files
(2400 × 1800) open and are upgraded to v2 on the next save. Neither reopening
nor saving overwrites the original. Both the spreadsheet-bound dialog and
standalone app use the same embedded browser canvas. The canonical Sheet adds
the draft queue; Screenshot Drop keeps Drive-only boundaries.

AI answers render a safe Markdown subset: headings, bold/emphasis, lists, code
blocks, tables, blockquotes, rules and HTTP(S) links. Raw HTML is displayed as
text, remote Markdown images are not loaded, and JavaScript links are not made
clickable. Original Markdown remains unchanged in private memory and when copied
or adopted as text, so readable display never alters the original answer.

## Manual Colab processing

Open [Canvas-Colab.ipynb](Canvas-Colab.ipynb) in
[Google Colab](https://colab.research.google.com/) under your own account:

1. Download the editable canvas JSON from Screenshot Drop (or Drive LINE / Canvas).
2. Upload it using the notebook's file-upload cell; inspect the material IDs.
   v1 files are upgraded to v2; rich text, tables, shapes and crops are rendered.
3. Explicitly populate `SELECTED_IDS` to prepare a prompt. Optionally edit
   `TEXT_REPLACEMENTS` (text or rich-text objects) or `POSITIONS`, then
   execute the processing cells.
4. Download the new JSON and ZIP (individual images, text, table CSV, selected
   prompt and    PNG preview). Reopen the JSON in Screenshot Drop.

This is actual interactive Python processing, **not** an automatic/free LLM
backend. No API calls, keys, Drive mounting or account credentials are used.
Only a manually uploaded canvas enters your Colab runtime; uploads contain all
materials, even those excluded from the prepared prompt. Colab preview fonts
may lack Chinese glyphs (install `fonts-noto-cjk`), but JSON text is preserved.
The [official Colab FAQ](https://research.google.com/colaboratory/faq.html) states
that free resources are not guaranteed/unlimited and restricts bypassing the
notebook UI with primarily web-UI usage. Do not use it as a persistent API server.

Validation:
`node --test PHCEP/tests/screenshot-drop.test.cjs PHCEP/tests/screenshots.test.cjs`;
the notebook round-trip test is `python PHCEP/tests/test_canvas_colab.py`
(requires Pillow, already provided in standard Colab runtimes).

The **編輯** tab contains the compact controls and previews; explanatory text
and model refresh are in **說明**, and history/HITL controls are in **記憶**.
All saves create new files, never overwrite originals. Google document import
exports plain text and loses original formatting; Google drawings export PNG
and are saved as PNG, not editable drawing objects. Text drafts are capped at
12000 characters, instructions at 4000. Document creation uses Drive's text
import API directly in the validated folder, with the existing Drive scope.
Drive source search is paginated (30 results), caches small catalogues in the
owner's user cache for 120 seconds, and supports at most 500 folders / 3000
eligible files. Drive-picker imports revalidate LINE ancestry; URL imports and
referenced source IDs revalidate readability/type/trash state. Every save
revalidates live LINE ancestry, even when an old folder list is still displayed.

Multiple screenshots stay as separate PNG/JPEG originals. Same-named files are
never overwritten. Limits: 5 MB per image, 20 mixed materials / 25 MB of images per open queue.
Remove completed queue entries to make room. Unsaved images are held only in
memory; closing or refreshing discards them. Ambiguous failed uploads are not
retried automatically: check Drive before re-pasting.

Uploading never changes sharing. Files/folders may inherit destination access:
an owner-only upload window does **not** make a publicly shared LINE folder or
its contents private. Uploading never calls AI. No telemetry or local screenshot
storage is used.

## CGU AI interaction and secrets

Configure secrets in the **dedicated Screenshot Drop** project's
**Project Settings → Script Properties**, not the public LINE webhook project:

| Property | Value |
| --- | --- |
| `CGU_API_KEY` | Your CGU portal API key (required only for AI) |
| `CGU_MODEL` | `gemma-4-26b-a4b-it` (default), or `nemotron-3.5-bolt-74b-a9b` |
| `GEMINI_API_KEY` | Optional, separate Google Gemini API key; Google sign-in is not an API key |
| `SCREENSHOT_MEMORY_SHEET_ID` | Set automatically on the first valid AI send; optional **檢查記憶** can also initialize it. Do not use the clinical sheet |
| `SCREENSHOT_GOOGLE_MODELS` | Validated model IDs cached by **核對帳號可用模型**; not a secret |

Paste the key yourself from your local secure copy. Never put it in `Code.gs`,
HTML, a URL, a deployment description, a screenshot, a log, or chat.
`PHCEP/CGU_API_key` is excluded by the repository's `.gitignore` and is never
read by the build or included in clasp uploads. Git ignore does not protect a
local file, OneDrive copies, or previously committed secrets. Keep it in a
password manager/approved secret store rather than a synced source folder;
rotate it in the portal if it has been exposed.

Script Properties are server-side configuration, **not** an isolated vault:
all project editors can read them or run code that reads them. Keep this project
owner-only with no untrusted editors. For multi-user deployments requiring
stronger audit/access controls, use Google Cloud Secret Manager with appropriate
IAM instead of sharing this project. Rotate by replacing `CGU_API_KEY`; no
redeployment is needed for a property-only change.

Before or after saving screenshots:

1. No memory setup click is required. The first valid send creates private
   memory under the same request lock if no memory ID is configured, then
   validates privacy/schema and records intent before contacting the provider.
   Existing memory is reused, never silently replaced if inaccessible or corrupt.
2. Check **AI** on up to 3 pending or saved images, then choose a model.
   Text-only models require no selected images; they do not silently perform OCR.
3. Type a question (up to 4000 characters), then **Enter** to send or click
   **送出**. **Shift+Enter** inserts a newline. IME composition does not send.
   The per-request consent checkbox is removed; sending is still an explicit
   action. Use only deidentified, nonconfidential content. No automatic AI call
   occurs on paste, upload, model change, search or page load.
4. Ask follow-ups without a fixed turn limit; current source selections remain
   editable between turns. Each request includes only currently selected source
   text/images, plus optional recent conversation. Recent context keeps newest
   complete pairs within 36000 characters and 100 messages; omitted older context
   is indicated, not resent. This is a character budget, not a token guarantee.
   Old answers can mention old sources: uncheck **帶入最近對話** for a
   source-only question. Copy the last answer with **複製最後答案**.

Every request rechecks live Drive location/trash state and PNG/JPEG content
(5 MB each), and sends selected bytes rather than making Drive links public.
Drive sources may be owner-readable outside LINE via explicit URL imports;
save destinations remain LINE or any descendant folder. Reopened image IDs
appear as explicit **載入舊圖** controls, never hidden mandatory selections.
Each follow-up sends currently selected images and selected source text again
plus optional text conversation. Pixel edits use only the current image/prompt,
not prior conversation. Prompts, answers and the exact provider context
are now recorded in a separate private Sheet (see below), not the LINE folder.
This does not establish a provider's retention policy:
verify institutional policy before use; a campus model is not automatic permission
to process patient information.

The backend uses the documented fixed endpoint
`https://air.cgu.edu.tw/cgullmapi/v1/chat/completions`, with server-side Bearer
authentication and base64 `image_url` input. CGU OpenAI models use
`https://air.cgu.edu.tw/cgullmapi/v1/responses` with `store: false`.
Actual pixel editing uses CGU's fixed `/v1/images/edits` endpoint with one
multipart `image`, `n=1`, `quality=low`, `size=1024x1024`, and PNG output.
It is explicitly selected and may charge the CGU OpenAI dollar quota. The
result may alter aspect ratio, text or details; verify it before saving.
Only validated base64 PNG results are accepted; arbitrary returned URLs are
not fetched. No automatic image generation, retry, provider fallback or save.
Google uses `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`,
inline image bytes and a server-side `x-goog-api-key` header, never a URL key.
No automatic external-provider fallback, redirects, retries,
tools, file modifications or LINE sending. AI may misread text or hallucinate;
professional verification is required. Output truncation is displayed explicitly.
HTTP errors are shown without echoing provider bodies/keys.

Reference: [CGU API calling guide](https://air.cgu.edu.tw/workspace4/LLMAPI/api_call.html)
and [API key/model quota portal](https://air.cgu.edu.tw/workspace4/LLMAPI/index.php).

### Which model to choose

| Group | Models | Use and data destination |
| --- | --- | --- |
| CGU campus vision | `gemma-4-26b-a4b-it`, `nemotron-3.5-bolt-74b-a9b` | Screenshot/OCR/summary; Gemma is the default, Nemotron for more reasoning. CGU campus Token quota. |
| CGU campus text | `gpt-oss-120b`, `nemotron-3-super-120b-a12b` | Text reasoning/code only; deselect images. Campus Token quota. |
| CGU Ollama | `gpt-oss:20b`, `translategemma:latest` | Simple text/translation only; cold starts may be slow. |
| CGU → OpenAI | `gpt-6-luna`, `gpt-5.6-luna` | Explicit external-provider selection, CGU dollar quota. CGU recommends Luna for low cost; image availability must be confirmed against actual gateway behavior. |
| CGU → OpenAI image editing | `gpt-image-2`, `gpt-image-1.5`, `gpt-image-1`, `gpt-image-1-mini`, `chatgpt-image-latest` | Only in actual image-edit mode, one image per new request. Dollar quota; output is an unsaved PNG draft. |
| Google Gemini | `gemini-2.5-flash`, `gemini-2.5-pro`, and eligible models returned by model refresh | Separate Google key/quota/policy. Flash for speed, Pro for more reasoning. Defaults may be retired or unavailable; refresh your account's catalogue. |

**核對帳號可用模型** queries CGU `/v1/models` and, when configured, Google's
model list without sending screenshots/history. Google catalogue entries are
limited to Gemini `generateContent` models, excluding specialist image/audio/
live/embedding variants. A listed model does not guarantee a successful request
or sufficient quota. The app explains specialist CGU image-generation, audio,
embedding and Codex-only models separately rather than sending chat payloads to
incompatible endpoints. Model descriptions and quotas follow provider docs;
they are not clinical quality guarantees.

For Gemini, obtain a key from [Google AI Studio](https://aistudio.google.com/apikey)
and enter it yourself in `GEMINI_API_KEY`. Check [Google data terms](https://ai.google.dev/gemini-api/terms)
and billing before use. Free/paid services can have different data handling;
this app does not claim a clinical-compliance approval.

### Private memory and human-in-the-loop (HITL)

The app creates **Screenshot Drop - Private AI Memory**, an owner-only Sheet in
My Drive, not inside the potentially shared LINE folder. Every read/write checks
owner, public/domain sharing, named editors/viewers and exact headers. Shared,
trashed, inaccessible or altered configured memory fails visibly before a provider call.
Uploading remains usable even if AI keys or memory are unavailable.

Google HTTP **402 Payment Required** indicates depleted Prepay credits under
[Google's error documentation](https://ai.google.dev/gemini-api/docs/api-errors).
Check the key's project/account billing and credits yourself in Google AI Studio.
Creating/checking memory, changing a key in the same project, or retrying cannot
restore credits. The UI shows billing guidance and offers explicit CGU campus
selection without submitting the retained prompt. No automatic retry, provider
fallback, payment, top-up or auto-reload is performed.

Each request first stores a durable `PENDING` record with request/conversation ID,
time, provider/model, prompt, screenshot IDs (not image bytes), and prior text
context. Success stores the original answer and truncation flag; failures become
`FAILED_OR_UNCERTAIN` with a sanitized error. A repeated request ID is rejected,
not automatically resent. If a request/response is interrupted, inspect the
record before retrying. A pending row may represent an already processed
provider request. Limits: 5000 requests per Sheet, 6 turns per active conversation,
36000 characters of prior context. Keep private archives before reaching capacity.
Text draft content and referenced Drive source IDs are included in the recorded
prompt. Pending clipboard/imported image bytes are not persisted to Drive or the
Sheet before confirmation. Image-edit answers record an output SHA256 fingerprint,
not the PNG bytes. Reopening such memory restores text only: reselect the image
before another pixel edit. The original image result is available only in the
current page until it is explicitly saved.

**搜尋／最近紀錄** shows at most 20 matching records. Search never sends them to
AI. **開啟／帶入對話並修訂** explicitly restores context and source image IDs into
a new branch (latest 5 prior turns); future sends revalidate images. Clearing
the current conversation does not delete records.

The review panel stores a **separate revised answer**, notes and status
(`Pending review`, `Approved`, `Rejected`). Original model output is not
overwritten by the review UI. Only an approved revision replaces the selected
answer when that record is explicitly reopened; unapproved/rejected revisions
are not used. Existing in-window context is unchanged until reopened.
Approval is manual quality control, not automated clinical validation.
There is no automatic training, fine-tuning, vector retrieval, knowledge-base
publication or LINE sending. This is reusable, inspectable context for future
HITL work, not a claim that a provider remembers or learns from your records.

The Sheet itself remains owner-editable. Restrict its access and do not move it
into a shared folder; do not manually change IDs/headers/original context.
Prompts/answers/revisions use the Sheets v4 API's `RAW` value input mode,
preserving leading quotes/formula-looking text without parsing or executing it.
Records persist until you delete them privately; no automatic retention deletion
is configured. Do not store confidential/patient-identifiable content.

## Verify without messaging friends

- Confirm the deployment is **Only myself**.
- Signed out / another account must not access the page or upload RPCs.
- While signed in as owner, paste a nonconfidential test image, rename it and
  save one directly in LINE and one in a chosen test group.
- Check filenames, images, destination and existing sharing in Drive.
- No LINE message should be sent: this project contains no messaging calls.
- With the configured key, explicitly select only a synthetic, nonconfidential
  image, ask a question and a follow-up, test copy/reset and verify no file
  mutation. Do not use patient screenshots for deployment validation.

Local tests: `node --test PHCEP/tests/screenshot-drop.test.cjs PHCEP/tests/screenshots.test.cjs`.
Local mocks do not replace the live Google authorization/upload checks above.
