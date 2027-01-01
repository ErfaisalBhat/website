const { google } = require('googleapis');
const { Readable } = require('stream');
const path = require('path');
const { loadGoogleCredentials } = require('../config/googleCredentials');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

// -----------------------------------------------------------------------
// Google Drive OAuth2 uploader (Refresh Token approach)
// -----------------------------------------------------------------------
// Setup (one-time):
//   1. Place your OAuth2 credentials JSON at: backend/config/credentials.json
//   2. Run:  node backend/utils/generateRefreshToken.js
//   3. Copy the printed refresh_token into backend/.env as GOOGLE_REFRESH_TOKEN
//   4. Set GOOGLE_DRIVE_FOLDER_ID in backend/.env to your Drive folder ID
// -----------------------------------------------------------------------

// Cache the Drive client so we don't re-read credentials on every request
let _cachedDriveClient = null;

function getDriveClient() {
  if (_cachedDriveClient) return _cachedDriveClient;

  const { client_id, client_secret } = loadGoogleCredentials();
  const refreshToken = process.env.GOOGLE_REFRESH_TOKEN;

  if (!refreshToken) {
    throw new Error(
      'GOOGLE_REFRESH_TOKEN is not set in .env. ' +
      'Run: node backend/utils/generateRefreshToken.js  to get your token.'
    );
  }

  const oAuth2Client = new google.auth.OAuth2(client_id, client_secret);
  oAuth2Client.setCredentials({ refresh_token: refreshToken });

  _cachedDriveClient = google.drive({ version: 'v3', auth: oAuth2Client });
  return _cachedDriveClient;
}

// Inside a Drive search, a quote would end the name early and let the rest of it change
// what the search finds, and every file found is replaced or deleted below
const searchText = (value) => String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'");

// Lets anyone who has the link see the file
const shareWithAnyone = (drive, fileId) => drive.permissions.create({
  fileId,
  requestBody: { role: 'reader', type: 'anyone' },
});

/**
 * Upload a file buffer to Google Drive.
 * @param {Object} options
 * @param {Buffer}  options.buffer    - File data
 * @param {string}  options.mimeType  - e.g. 'image/jpeg'
 * @param {string}  options.fileName  - Name to give the file on Drive
 * @param {string}  [options.folderId] - Drive folder ID (falls back to env var)
 * @param {boolean} [options.isPublic] - Share with anyone who has the link. Only for images shown on pages.
 * @returns {Promise<{fileId, webViewLink, directUrl}>}
 */
async function uploadFileToDrive({ buffer, mimeType, fileName, folderId, isPublic = false }) {
  const drive = getDriveClient();

  const targetFolderId = folderId || process.env.GOOGLE_DRIVE_FOLDER_ID;
  if (!targetFolderId) {
    throw new Error(
      'GOOGLE_DRIVE_FOLDER_ID is not set in .env and no folderId was passed.'
    );
  }

  let existingFileId = null;
  let existingWebViewLink = null;
  let allExistingFiles = [];

  // 1. Search for existing file
  try {
    const searchResponse = await drive.files.list({
      q: `name='${searchText(fileName)}' and '${targetFolderId}' in parents and trashed=false`,
      fields: 'files(id, webViewLink)',
      spaces: 'drive'
    });
    if (searchResponse.data.files && searchResponse.data.files.length > 0) {
      allExistingFiles = searchResponse.data.files;
      existingFileId = allExistingFiles[0].id;
      existingWebViewLink = allExistingFiles[0].webViewLink;
    }
  } catch (err) {
    console.error('Error searching Drive:', err.message);
  }

  const readableStream = new Readable();
  readableStream.push(buffer);
  readableStream.push(null);

  // 2. Update or Create
  if (existingFileId) {
    try {
      // Update existing
      await drive.files.update({
        fileId: existingFileId,
        media: { mimeType, body: readableStream }
      });
      
      // Cleanup duplicates if any
      for (let i = 1; i < allExistingFiles.length; i++) {
        try { await drive.files.delete({ fileId: allExistingFiles[i].id }); } catch (e) {}
      }

      const directUrl = `https://lh3.googleusercontent.com/d/${existingFileId}`;
      return { fileId: existingFileId, webViewLink: existingWebViewLink, directUrl };
    } catch (updateErr) {
      console.error('Error updating existing Drive file:', updateErr.message);
      throw updateErr; // Don't fall through to create!
    }
  } else {
    // Create new
    const response = await drive.files.create({
      requestBody: { name: fileName, parents: [targetFolderId] },
      media: { mimeType, body: readableStream },
      fields: 'id, webViewLink, webContentLink',
    });

    const fileId = response.data.id;

    if (isPublic) await shareWithAnyone(drive, fileId);

    const directUrl = `https://lh3.googleusercontent.com/d/${fileId}`;
    return { fileId, webViewLink: response.data.webViewLink, directUrl };
  }
}

/**
 * Delete a file from Google Drive by its file ID.
 * Silently ignores "not found" errors.
 * @param {string} fileId
 */
async function deleteFileFromDrive(fileId) {
  if (!fileId) return;
  try {
    const drive = getDriveClient();
    await drive.files.delete({ fileId });
  } catch (err) {
    if (err?.response?.status !== 404) {
      console.error('Google Drive delete error:', err.message);
    }
  }
}

/**
 * Create a NEW file on Google Drive (never overwrites existing files).
 * Used for certificate versioning where every changed version must be preserved.
 * The file stays private to the institute's Drive account.
 * @param {Object} options
 * @param {Buffer}  options.buffer    - File data
 * @param {string}  options.mimeType  - e.g. 'application/pdf'
 * @param {string}  options.fileName  - Name to give the file on Drive
 * @param {string}  [options.folderId] - Drive folder ID (falls back to env var)
 * @returns {Promise<{fileId, webViewLink}>}
 */
async function createFileOnDrive({ buffer, mimeType, fileName, folderId }) {
  const drive = getDriveClient();

  const targetFolderId = folderId || process.env.GOOGLE_DRIVE_FOLDER_ID;
  if (!targetFolderId) {
    throw new Error(
      'GOOGLE_DRIVE_FOLDER_ID is not set in .env and no folderId was passed.'
    );
  }

  const readableStream = new Readable();
  readableStream.push(buffer);
  readableStream.push(null);

  const response = await drive.files.create({
    requestBody: { name: fileName, parents: [targetFolderId] },
    media: { mimeType, body: readableStream },
    fields: 'id, webViewLink, webContentLink',
  });

  return { fileId: response.data.id, webViewLink: response.data.webViewLink };
}

module.exports = { uploadFileToDrive, deleteFileFromDrive, createFileOnDrive };
