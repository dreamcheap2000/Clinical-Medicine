// Copy into any PHCEP-related Apps Script project as PropertyInventory.gs, then run
// printPropertyInventory from the editor. Read-only; no values are logged.
// Run separately in PHCEP LINE, NHI, Screenshot Drop and other helpers:
// property stores are project-specific.
function printPropertyInventory() {
  const uses = {
    LINE_CHANNEL_SECRET: 'LINE webhook verification. Must match Render LINE_CHANNEL_SECRET.',
    CHANNEL_SECRET: 'Legacy alias for LINE_CHANNEL_SECRET.',
    GATEWAY_SIGNING_SECRET: 'Verifies signed LINE envelopes from Render. Must match Render GATEWAY_SIGNING_SECRET.',
    LINE_CHANNEL_ACCESS_TOKEN: 'Sends replies/messages through LINE Messaging API.',
    CHANNEL_ACCESS_TOKEN: 'Legacy alias for LINE_CHANNEL_ACCESS_TOKEN.',
    GEMINI_API_KEY: 'Authorizes Gemini requests for PHCEP AI features.',
    SPREADSHEET_ID: 'PHCEP main spreadsheet for LINE conversations, forms and workflow records.',
    IMAGE_FOLDER_ID: 'Google Drive folder used for PHCEP images/screenshots.',
    DRIVE_FOLDER_ID: 'Legacy alias for IMAGE_FOLDER_ID.',
    TRUSTED_EDITOR_EMAILS: 'Allowlist of clinicians authorized to perform protected PHCEP actions.',
    CDR_FORM_ID: 'Google Form identifier for the CDR workflow.',
    CDR_FORM_URL: 'Link to the CDR Google Form.',
    CDR_LINE_ITEM_ID: 'CDR form item used to store the correlated LINE user ID.',
    CDR_TOKEN_ITEM_ID: 'CDR form item used to correlate the signed invitation token.',
    CDR_RESPONSE_SHEET_ID: 'Actual CDR response-sheet ID discovered by setup.',
    CDR_PROVISION_STAGE: 'Setup-managed CDR provisioning state.',
    CDR_PROVISION_STEP: 'Setup-managed resumable CDR construction step.',
    CDR_RAW_RESPONSE_BACKUP_ID: 'Backup sheet ID before disabling linked raw form responses.',
    CDR_RAW_RESPONSES_DISABLED: 'True after the managed raw-response destination is disabled.',
    VITALS_FORM_ID: 'Google Form identifier for daily vitals collection.',
    VITALS_FORM_URL: 'Link to the daily vitals Google Form.',
    VITALS_LINE_ITEM_ID: 'Vitals form item used to store the correlated LINE user ID.',
    VITALS_TOKEN_ITEM_ID: 'Vitals form item used to correlate the signed invitation token.',
    VITALS_RESPONSE_SHEET_ID: 'Actual vitals response-sheet ID discovered by setup.',
    VITALS_PROVISION_STAGE: 'Setup-managed vitals provisioning state.',
    VITALS_PROVISION_STEP: 'Setup-managed resumable vitals construction step.',
    VITALS_RAW_RESPONSE_BACKUP_ID: 'Backup sheet ID before disabling linked raw form responses.',
    VITALS_RAW_RESPONSES_DISABLED: 'True after the managed raw-response destination is disabled.',
    GOOGLE_FORM_URL: 'Legacy alias for the CDR form URL.',
    GOOGLE_FORM_BASE_URL: 'Legacy alias for the CDR form URL.',
    CLINICIAN_SEND_ON_EDIT: 'Enables or disables sending when the clinician edits the designated operation column.',
    AI_CURATED_QA_OPT_IN: 'Opt-in for AI-assisted curated question/answer suggestions.',
    PHCEP_SUGGESTION_LIMIT: 'Limits the number of PHCEP suggestions.',
    REPLY_LIBRARY_FOLDER_ID: 'Optional Drive folder ID override for the PHCEP reply library.',
    NHI_PATIENT_SHEET_ID: 'NHI patient spreadsheet, used by the bound web app when no spreadsheet UI is active.',
    NHI_PATIENT_LAST_ROW_ID: 'Monotonic NHI rowId counter. Do not reset or manually reuse IDs.',
    NHI_GATEWAY_SIGNING_SECRET: 'Verifies NHI API envelopes. Must match Render PATIENT_APPS_SCRIPT_SIGNING_SECRET.',
    NHI_PATIENT_SHEET_TAB: 'Legacy importer setting; the current bound script uses the NHI tab name in code.',
    HAH_DATA_ENABLED: 'Explicit opt-in for HaH operations in the bound NHI project.',
    SCREENSHOT_OWNER_EMAIL: 'Exact owner account for the owner-only Screenshot Drop web app.',
    SCREENSHOT_FOLDER_ID: 'Optional LINE folder ID override for Screenshot Drop; defaults only for the reviewed project.',
    CGU_API_KEY: 'Optional Screenshot Drop campus model credential.',
    CGU_MODEL: 'Screenshot Drop selected model ID.',
    SCREENSHOT_GOOGLE_MODELS: 'Cached Google model IDs; not a credential and safe to rebuild.',
    SCREENSHOT_MEMORY_SHEET_ID: 'Private Screenshot Drop AI-memory spreadsheet ID.',
    STROKE_SYNTHETIC_SPREADSHEET_ID: 'Synthetic-only stroke-sheet prototype spreadsheet ID.',
    PROPERTY_BACKUP_OWNER_EMAIL: 'Owner gate used by the encrypted Script Property backup helper.'
  };
  const props = PropertiesService.getScriptProperties().getProperties();
  const entries = Object.keys(uses).sort().map(function(name) {
    const present = Object.prototype.hasOwnProperty.call(props, name);
    return {
      name: name,
      status: !present ? 'NOT_SET_IN_THIS_PROJECT' :
        String(props[name]).trim() ? 'CONFIGURED' : 'EMPTY',
      value: '[REDACTED]',
      use: uses[name]
    };
  });
  let unknownCount = 0;
  Object.keys(props).sort().forEach(function(name) {
    if (Object.prototype.hasOwnProperty.call(uses, name)) return;
    unknownCount++;
    // Runtime property names can themselves contain user IDs or other private data.
    entries.push({
      name: '[UNRECOGNIZED_PROPERTY_' + unknownCount + ']',
      status: String(props[name]).trim() ? 'CONFIGURED' : 'EMPTY',
      value: '[REDACTED]',
      use: name.indexOf('PHCEP_DRIVE_TARGET_') === 0 ?
        'Per-target Drive workflow state; key and value withheld.' :
        'Unrecognized configuration or runtime state; inspect privately in Project Settings.'
    });
  });
  const report = {
    scope: 'Current Apps Script project / Script Properties only',
    warning: 'Configured means nonempty, not verified or valid. Missing entries may belong to the other project.',
    properties: entries,
    renderEnvironmentReference: {
      LINE_CHANNEL_SECRET: 'Verifies incoming LINE webhook signatures.',
      GATEWAY_SIGNING_SECRET: 'Signs outgoing LINE envelopes to PHCEP Apps Script.',
      PHCEP_BACKEND_MODE: 'Selects the LINE backend; independent of PATIENT_BACKEND.',
      PHCEP_APPS_SCRIPT_URL: 'PHCEP LINE web-app /exec URL; do not replace with the NHI URL.',
      PHCEP_SPRING_BOOT_URL: 'Alternative LINE backend URL when that mode is selected.',
      PATIENT_API_ENABLED: 'Enables patient routes in the shared Render gateway.',
      PATIENT_API_TOKEN: 'Clinician bearer token; also entered in Tampermonkey, not a Google credential.',
      PATIENT_BACKEND: 'APPS_SCRIPT for locked NHI writes; GOOGLE_SHEETS is read-only compatibility.',
      PHCEP_PATIENT_APPS_SCRIPT_URL: 'NHI bound web-app /exec URL, separate from the LINE deployment.',
      PATIENT_APPS_SCRIPT_SIGNING_SECRET: 'Must match NHI project NHI_GATEWAY_SIGNING_SECRET, not the clinician token.',
      GOOGLE_SERVICE_ACCOUNT_JSON: 'Google credentials for direct Sheets mode only; unused in APPS_SCRIPT mode.',
      GOOGLE_SHEET_ID: 'Spreadsheet ID for direct Sheets mode only.',
      GOOGLE_SHEET_TAB: 'Worksheet name for direct Sheets mode only.',
      HAH_API_ENABLED: 'Separately gates HaH routes after the Apps Script patient backend is enabled.',
      LOCAL_PATIENT_ENABLED: 'Explicit gate for the workstation-local patient bridge.',
      LOCAL_HAH_ENABLED: 'Explicit HaH gate for the workstation-local bridge.',
      GOOGLE_API_KEY: 'Not used by the patient gateway or PHCEP transport.',
      PORT: 'Render-provided listening port.'
    },
    renderNotice: 'Reference only: Apps Script cannot read or verify Render environment variables.'
  };
  console.log(report.scope + '. Values are redacted.');
  entries.filter(function(entry) { return entry.status !== 'NOT_SET_IN_THIS_PROJECT'; })
    .forEach(function(entry) {
      console.log(entry.name + ' | ' + entry.status + ' | ' + entry.use);
    });
  console.log(report.renderNotice);
  return report;
}
