// Separate worksheet; values are explicit observations, never inferred.
const HAH_TAB_ = 'NHI在宅急症個案';
const HAH_TEXT_FIELDS_ = [
  'cph_txtID', 'cph_txtBirth_txt', 'cph_txtNAME', 'cph_cboSEX_txt',
  'cph_txtHOSP_TEAM_ID', 'cph_txtPRSN_ID', 'cph_txtNURSE_PRSN_ID',
  'cph_txtCASE_DATE_txt', 'cph_txtAPPL_DATE_txt', 'cph_txtTEL_D', 'cph_txtTEL_N',
  'cph_selAreaNo1', 'cph_selAreaNo2', 'cph_txtINFORM_ADDR', 'cph_txtLIVING_OTH',
  'cph_txtLANGUAGE_OTH', 'cph_txtCONTACT', 'cph_txtCONTACT_RELATION',
  'cph_txtCONTACT_TEL', 'cph_txtCAREGIVERS_OTH', 'cph_txtDECISION_OTH',
  'cph_txtCONS_STATUS_OTH', 'cph_txtBRE_OTH', 'cph_txtEAT_OTH', 'cph_txtDRAIN_OTH',
  'cph_txtSKIN_PLACE', 'cph_txtSKIN_SIZE1', 'cph_txtSKIN_SIZE2',
  'cph_txtSKIN_SIZE3', 'cph_txtSKIN_LEVEL', 'cph_txtSKIN_TYPE_OTH',
  'cph_txtADL', 'cph_txtLIMBS_U_L', 'cph_txtLIMBS_U_R', 'cph_txtLIMBS_D_L',
  'cph_txtLIMBS_D_R', 'cph_txtNARRATIVE', 'cph_cboINDICATIONS_txt',
  'cph_cboCARE_MODEL_txt', 'cph_txtICD_CODE', 'cph_txtICD_CODE_R1',
  'cph_txtCARE_PLAN', 'cph_txtORDER'
];
const HAH_CHOICE_FIELDS_ = [
  'cph_ralLIVING_STATUS1', 'cph_ralLIVING_STATUS2', 'cph_ralLIVING_STATUS3', 'cph_ralLIVING_STATUS4',
  'cph_chkLANGUAGE_0', 'cph_chkLANGUAGE_1', 'cph_chkLANGUAGE_2', 'cph_chkLANGUAGE_3', 'cph_chkLANGUAGE_4',
  'cph_chkSOCIAL_WELFARE1', 'cph_chkSOCIAL_WELFARE2', 'cph_chkSOCIAL_WELFARE3',
  'cph_chkSOCIAL_WELFARE4', 'cph_chkSOCIAL_WELFARE5', 'cph_chkSOCIAL_WELFARE6',
  'cph_chkCAREGIVERS_0', 'cph_chkCAREGIVERS_1', 'cph_chkCAREGIVERS_2', 'cph_chkCAREGIVERS_3', 'cph_chkCAREGIVERS_4',
  'cph_chkDECISION_0', 'cph_chkDECISION_1', 'cph_chkDECISION_2', 'cph_chkDECISION_3', 'cph_chkDECISION_4',
  'cph_ralCONS_STATUS_0', 'cph_ralCONS_STATUS_1', 'cph_ralCONS_STATUS_2',
  'cph_ralCONS_STATUS_3', 'cph_ralCONS_STATUS_4', 'cph_ralCONS_STATUS_5',
  'cph_ralMOOD_STATUS_0', 'cph_ralMOOD_STATUS_1', 'cph_ralMOOD_STATUS_2', 'cph_ralMOOD_STATUS_3',
  'cph_ralUNDERSTAND_0', 'cph_ralUNDERSTAND_1', 'cph_ralUNDERSTAND_2', 'cph_ralUNDERSTAND_3',
  'cph_chkBRE1', 'cph_chkBRE2', 'cph_chkBRE3', 'cph_chkBRE4', 'cph_chkBRE5', 'cph_chkBRE6',
  'cph_ralEAT_0', 'cph_ralEAT_1', 'cph_ralEAT_2', 'cph_ralEAT_3',
  'cph_chkDRAIN1', 'cph_chkDRAIN2', 'cph_chkDRAIN3', 'cph_chkDRAIN4', 'cph_chkDRAIN5', 'cph_chkDRAIN6',
  'cph_ralSKIN1', 'cph_ralSKIN2', 'cph_chkSKIN_TYPE1', 'cph_chkSKIN_TYPE2',
  'cph_chkSKIN_TYPE3', 'cph_chkSKIN_TYPE4', 'cph_chkSKIN_TYPE5',
  'cph_chkTUBE_0', 'cph_chkTUBE_1', 'cph_chkTUBE_2',
  'cph_chkORDER_0', 'cph_chkORDER_1', 'cph_chkORDER_2', 'cph_chkORDER_3',
  'cph_chkORDER_4', 'cph_chkORDER_5'
];
const HAH_HEADERS_ = ['recordId', 'workflowStatus', 'extractionRequestId']
  .concat(HAH_TEXT_FIELDS_, HAH_CHOICE_FIELDS_);
const HAH_UUID_ = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function hahSheet_() {
  const sheet = nhiSpreadsheet_().getSheetByName(HAH_TAB_);
  if (!sheet) nhiApiError_(503, 'HAH_SETUP_REQUIRED');
  if (sheet.getMaxColumns() < HAH_HEADERS_.length ||
      sheet.getRange(1, 1, 1, HAH_HEADERS_.length).getValues()[0]
        .some(function(value, index) { return value !== HAH_HEADERS_[index]; })) {
    nhiApiError_(503, 'HAH_SCHEMA_ERROR');
  }
  return sheet;
}

function hahSetupSheet() {
  nhiWithLock_(function() {
    const ss = nhiSpreadsheet_();
    let sheet = ss.getSheetByName(HAH_TAB_);
    if (!sheet) sheet = ss.insertSheet(HAH_TAB_);
    if (sheet.getLastRow() !== 0) {
      hahSheet_();
      return;
    }
    if (sheet.getMaxColumns() < HAH_HEADERS_.length)
      sheet.insertColumnsAfter(sheet.getMaxColumns(), HAH_HEADERS_.length - sheet.getMaxColumns());
    sheet.getRange(1, 1, 1, HAH_HEADERS_.length).setValues([HAH_HEADERS_]).setFontWeight('bold');
    sheet.setFrozenRows(1);
    sheet.getRange(2, 1, sheet.getMaxRows() - 1, HAH_HEADERS_.length).setNumberFormat('@');
    const status = SpreadsheetApp.newDataValidation()
      .requireValueInList(['DRAFT', 'PENDING'], true).setAllowInvalid(false).build();
    sheet.getRange(2, 2, sheet.getMaxRows() - 1, 1).setDataValidation(status);
    const choice = SpreadsheetApp.newDataValidation()
      .requireValueInList(['1', '0'], true).setAllowInvalid(false).build();
    sheet.getRange(2, 4 + HAH_TEXT_FIELDS_.length, sheet.getMaxRows() - 1,
      HAH_CHOICE_FIELDS_.length).setDataValidation(choice);
  });
  SpreadsheetApp.getUi().alert('在宅急症工作表已建立或檢查。請參閱 HaH 操作說明。');
}

function hahInitializeSelectedRow() {
  nhiWithLock_(function() {
    const sheet = hahSheet_();
    const active = nhiSpreadsheet_().getActiveSheet();
    const range = active.getActiveRange();
    if (active.getSheetId() !== sheet.getSheetId() || !range || range.getNumRows() !== 1 ||
        range.getRow() < 2) throw new Error('請選取在宅急症工作表中的單一資料列。');
    const row = range.getRow();
    const cells = sheet.getRange(row, 1, 1, 3).getValues()[0];
    if (cells.some(function(value) { return value !== ''; }))
      throw new Error('此列已有識別碼或狀態，未變更。');
    sheet.getRange(row, 1, 1, 2).setValues([[Utilities.getUuid(), 'DRAFT']]);
  });
  SpreadsheetApp.getUi().alert('已建立 DRAFT 識別碼。完成資料並核對後，手動改為 PENDING。');
}

function hahRows_(sheet) {
  if (sheet.getLastRow() < 2) return [];
  const seen = new Set();
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, HAH_HEADERS_.length).getValues()
    .map(function(row) {
      if (row.every(function(value) { return value === ''; })) return null;
      const id = row[0];
      if (typeof id !== 'string' || !HAH_UUID_.test(id) || seen.has(id.toLowerCase()) ||
          !['DRAFT', 'PENDING'].includes(row[1])) nhiApiError_(409, 'HAH_ROW_ERROR');
      seen.add(id.toLowerCase());
      const fields = {};
      HAH_HEADERS_.slice(3).forEach(function(key, i) {
        const value = row[i + 3];
        if (value !== '') fields[key] = value;
      });
      return { id: id, status: row[1], receipt: row[2], fields: fields };
    }).filter(Boolean);
}

function hahValidateFields_(fields) {
  if (!fields || typeof fields !== 'object' || Array.isArray(fields))
    nhiApiError_(400, 'HAH_INVALID_FIELDS');
  const result = {};
  Object.keys(fields).sort().forEach(function(key) {
    const value = fields[key];
    if (!HAH_TEXT_FIELDS_.includes(key) && !HAH_CHOICE_FIELDS_.includes(key))
      nhiApiError_(400, 'HAH_INVALID_FIELDS');
    if (typeof value !== 'string' || value.length > 2000 ||
        /^[\s]*[=+\-@]/.test(value) || /[\u0000-\u0008\u000b-\u001f\u007f]/.test(value))
      nhiApiError_(400, 'HAH_INVALID_FIELDS');
    if (HAH_CHOICE_FIELDS_.includes(key) && !['0', '1'].includes(value))
      nhiApiError_(400, 'HAH_INVALID_FIELDS');
    if (value !== '') result[key] = value;
  });
  if (!result.cph_txtID || !result.cph_txtID.trim() ||
      !result.cph_txtBirth_txt || !result.cph_txtBirth_txt.trim())
    nhiApiError_(400, 'HAH_IDENTITY_REQUIRED');
  return result;
}

function hahDispatch_(action, payload, secret) {
  if (PropertiesService.getScriptProperties().getProperty('HAH_DATA_ENABLED') !== 'true')
    nhiApiError_(503, 'HAH_DISABLED');
  const sheet = hahSheet_();
  const rows = hahRows_(sheet);
  if (action === 'hah.read') {
    if (!payload || Object.keys(payload).join() !== 'recordId' ||
        typeof payload.recordId !== 'string' || !HAH_UUID_.test(payload.recordId))
      nhiApiError_(400, 'HAH_INVALID_RECORD_ID');
    const row = rows.find(function(item) { return item.id === payload.recordId; });
    if (!row) nhiApiError_(404, 'HAH_NOT_FOUND');
    if (row.status !== 'PENDING') nhiApiError_(409, 'HAH_NOT_PENDING');
    return { success: true, recordId: row.id, fields: hahValidateFields_(row.fields) };
  }
  if (!payload || Object.keys(payload).sort().join() !== 'fields,requestId' ||
      typeof payload.requestId !== 'string' || !HAH_UUID_.test(payload.requestId))
    nhiApiError_(400, 'HAH_INVALID_REQUEST');
  const fields = hahValidateFields_(payload.fields);
  const receipt = payload.requestId + ':' + nhiApiMac_(JSON.stringify(fields), secret);
  const existing = rows.find(function(row) {
    return String(row.receipt).split(':')[0] === payload.requestId;
  });
  if (existing) {
    if (existing.receipt !== receipt) nhiApiError_(409, 'HAH_REQUEST_CONFLICT');
    return { success: true, recordId: existing.id, workflowStatus: 'DRAFT' };
  }
  const id = Utilities.getUuid();
  const values = [id, 'DRAFT', receipt].concat(HAH_HEADERS_.slice(3).map(function(key) {
    return Object.prototype.hasOwnProperty.call(fields, key) ? fields[key] : '';
  }));
  sheet.insertRowsBefore(2, 1);
  sheet.getRange(2, 1, 1, HAH_HEADERS_.length).setNumberFormat('@').setValues([values]);
  SpreadsheetApp.flush();
  return { success: true, recordId: id, workflowStatus: 'DRAFT' };
}
