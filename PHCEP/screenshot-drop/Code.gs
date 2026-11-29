function phcepAuthorizeScreenshot_() {
  const owner = String(PropertiesService.getScriptProperties().getProperty('SCREENSHOT_OWNER_EMAIL') || '')
    .trim().toLowerCase();
  const active = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
  const effective = String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase();
  if (!owner || !active || active !== owner || effective !== owner) {
    throw new Error('Screenshot Drop is owner-only. Sign in with the configured Google account.');
  }
}

function doGet() {
  phcepAuthorizeScreenshot_();
  return HtmlService.createHtmlOutputFromFile('ScreenshotInbox')
    .setTitle('Screenshot Drop — LINE')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function phcepWithLock_(action) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) throw new Error('Another upload is in progress. Please try again shortly.');
  try {
    return action();
  } finally {
    lock.releaseLock();
  }
}
