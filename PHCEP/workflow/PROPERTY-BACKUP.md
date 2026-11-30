# Private property-value backup

This optional utility backs up actual Script Property names and values from one
Apps Script project. It does not read Render environment variables, Document
Properties, or User Properties. Runtime properties may contain private information,
not just credentials. Use only institution-approved accounts and storage.

## Standalone PHCEP project

1. Add [PropertyBackup.gs](./PropertyBackup.gs) to the standalone project.
2. Add an HTML file named `PropertyBackup`, with the contents of
   [PropertyBackup.html](./PropertyBackup.html).
3. If this project already has `doGet`, stop: integrate its routing rather than
   adding a second handler. The current PHCEP source has `doPost`, but no `doGet`.
4. Run `setupPropertyBackupOwner` from the editor, signed in as the project owner.
   It records `PROPERTY_BACKUP_OWNER_EMAIL`. The existing PHCEP manifest already
   includes Drive and user-email scopes. Reauthorize if Google asks.
5. Create a **separate Web app deployment**: **Execute as Me**, access **Only myself**.
   Do not change the LINE deployment, its URL, or its access settings. Do not choose
   public/Anyone access for this backup deployment. The owner check also rejects
   anonymous callers if these helper functions enter a public deployment later.
6. Open the private deployment URL as that owner. Enter a strong unique password
   twice, stored separately in a password manager. Click **Encrypt and save private
   Drive backup**, then confirm.
7. Open the returned Drive link and download the encrypted file. The file is created
   in the owner's My Drive root and explicitly set to private. Keep it private.
8. Test the backup using **Decrypt and download actual values** on the same page:
   select the downloaded encrypted JSON and enter its original password. This reads
   the file in the browser, without uploading it. The resulting JSON is plaintext:
   import it into your approved password manager and remove unnecessary plaintext
   copies, including any synced or clipboard-history copies.
9. Close the page when finished. Disable/archive the temporary backup deployment
   if it is no longer needed. There is no password recovery or automatic restore.

Encryption is browser Web Crypto AES-256-GCM with a random 16-byte salt, random
12-byte IV, and PBKDF2-HMAC-SHA256 (600,000 iterations). The password and plaintext
are not sent to Drive or execution logs by this utility. Apps Script reads its own
properties and returns them only to the authorized owner's page over HTTPS;
only encrypted ciphertext is sent back for Drive storage.

The page can also be saved from the repository and opened locally later for
decryption in a browser supporting Web Crypto. It has no third-party dependencies;
only the create-backup button requires Apps Script.

The encrypted file intentionally contains raw property data, not the use-case
inventory. [PropertyInventory.gs](./PropertyInventory.gs) documents use cases with
redacted values and emits one configured-property summary per log entry to avoid
the previous oversized JSON log. Save that source alongside the encrypted backup
if you want the reference descriptions available offline.

These are manual helper files, not part of the production deploy allowlists.
Run separately in each project if you also want an NHI Script Property backup.
Do not post decrypted output, credentials, or backup passwords in chat or git.
