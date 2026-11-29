// Optional owner-only backup utility. Copy this file and PropertyBackup.html into
// the standalone project. Do not add a second doGet if the project already has one.
// Setup and private deployment instructions are in PROPERTY-BACKUP.md.
function setupPropertyBackupOwner() {
  const active = Session.getActiveUser().getEmail();
  const effective = Session.getEffectiveUser().getEmail();
  if (!active || active !== effective) throw new Error('Run setup directly from the project owner account.');
  const props = PropertiesService.getScriptProperties();
  const previous = props.getProperty('PROPERTY_BACKUP_OWNER_EMAIL');
  if (previous && previous !== active) throw new Error('A different backup owner is already configured.');
  props.setProperty('PROPERTY_BACKUP_OWNER_EMAIL', active);
  console.log('Backup owner configured. No credentials were logged.');
}

function propertyBackupAuthorize_() {
  const owner = PropertiesService.getScriptProperties().getProperty('PROPERTY_BACKUP_OWNER_EMAIL');
  const active = Session.getActiveUser().getEmail();
  if (!owner || active !== owner || Session.getEffectiveUser().getEmail() !== owner) {
    throw new Error('Backup access denied. Use the owner-only deployment and owner account.');
  }
}

function doGet() {
  propertyBackupAuthorize_();
  return HtmlService.createHtmlOutputFromFile('PropertyBackup').setTitle('Private property backup');
}

function readPropertiesForEncryptedBackup() {
  propertyBackupAuthorize_();
  return {
    format: 'phcep-script-properties',
    version: 1,
    exportedAt: new Date().toISOString(),
    scriptId: ScriptApp.getScriptId(),
    warning: 'Includes actual credentials and possibly private runtime state. Does not include Render variables.',
    scriptProperties: PropertiesService.getScriptProperties().getProperties()
  };
}

function saveEncryptedPropertyBackup(envelope) {
  propertyBackupAuthorize_();
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope) ||
      Object.keys(envelope).sort().join() !==
        ['format', 'version', 'cipher', 'kdf', 'iterations', 'salt', 'iv', 'ciphertext'].sort().join() ||
      envelope.format !== 'phcep-encrypted-property-backup' || envelope.version !== 1 ||
      envelope.cipher !== 'AES-256-GCM' || envelope.kdf !== 'PBKDF2-SHA256' ||
      envelope.iterations !== 600000 ||
      typeof envelope.salt !== 'string' || !/^[A-Za-z0-9+/]{22}==$/.test(envelope.salt) ||
      typeof envelope.iv !== 'string' || !/^[A-Za-z0-9+/]{16}$/.test(envelope.iv) ||
      typeof envelope.ciphertext !== 'string' || envelope.ciphertext.length < 24 ||
      envelope.ciphertext.length > 7000000 || envelope.ciphertext.length % 4 !== 0 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(envelope.ciphertext)) {
    throw new Error('Invalid encrypted backup. No file was created.');
  }
  const name = 'PHCEP-properties-' +
    Utilities.formatDate(new Date(), 'UTC', 'yyyyMMdd-HHmmss') + '.encrypted.json';
  const file = DriveApp.createFile(name, JSON.stringify(envelope, null, 2), MimeType.PLAIN_TEXT);
  file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  return { name: name, url: file.getUrl() };
}
