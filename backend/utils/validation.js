// Checks for anything that arrives from a browser

// JSON can hold an object where the code expects text, for example { "$ne": null } as a
// roll number, which MongoDB would run as a search instruction. Only real text gets through.
const toText = (value) => (
  typeof value === 'string' || typeof value === 'number' ? String(value).trim() : ''
);

// Makes every character match only itself, so ".*" can't be used as a wildcard
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// For text placed inside an HTML email, so it is shown as written and never becomes a tag
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

// A file's name and type are whatever the browser says, so look at how the file begins
const isPdf = (buffer) => buffer.subarray(0, 5).toString('latin1') === '%PDF-';

const detectImage = (buffer) => {
  const start = buffer.subarray(0, 12).toString('hex');
  if (start.startsWith('89504e470d0a1a0a')) return { mimeType: 'image/png', ext: 'png' };
  if (start.startsWith('ffd8ff')) return { mimeType: 'image/jpeg', ext: 'jpg' };
  if (start.startsWith('52494646') && start.endsWith('57454250')) return { mimeType: 'image/webp', ext: 'webp' };
  return null;
};

const MIN_PASSWORD_LENGTH = 8;

// Earlier versions of this app created accounts with these, so they are public knowledge
const DEFAULT_PASSWORDS = ['admin', 'teacher', 'student', 'student123'];
const isDefaultPassword = (password) => DEFAULT_PASSWORDS.includes(password);

// Returns what is wrong with a new password, or null if it can be used
const passwordProblem = (password) => {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
  }
  if (isDefaultPassword(password)) return 'This password is publicly known. Please choose another one';
  return null;
};

module.exports = { toText, escapeRegex, escapeHtml, isPdf, detectImage, isDefaultPassword, passwordProblem };
