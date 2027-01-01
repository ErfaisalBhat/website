const fs = require('fs');
const path = require('path');

// The uploads folder is for images that anyone may see, so the Google client secret belongs
// in this folder. The old place is still read, so a server keeps working until it is moved.
const LOCATIONS = [
  path.join(__dirname, 'credentials.json'),
  path.join(__dirname, '../uploads/credentials.json')
];

const loadGoogleCredentials = () => {
  const file = LOCATIONS.find((location) => fs.existsSync(location));
  if (!file) {
    throw new Error(
      'Google credentials not found. Download the OAuth2 Web App credentials from ' +
      'Google Cloud Console and save them as backend/config/credentials.json.'
    );
  }
  return JSON.parse(fs.readFileSync(file, 'utf8')).web;
};

module.exports = { loadGoogleCredentials };
