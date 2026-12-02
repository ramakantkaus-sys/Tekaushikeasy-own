const path = require('path');
const crypto = require('crypto');

const ALLOWED_UPLOAD_EXTENSIONS = new Set([
  '.pdf', '.png', '.jpg', '.jpeg', '.webp', '.gif',
  '.mp4', '.webm', '.mp3', '.wav',
  '.csv', '.xlsx', '.xls', '.doc', '.docx', '.ppt', '.pptx',
  '.txt', '.md', '.json'
]);

function isAllowedUpload(filename = '') {
  const ext = path.extname(String(filename || '')).toLowerCase();
  return ALLOWED_UPLOAD_EXTENSIONS.has(ext);
}

function safeEqualText(a, b) {
  const s1 = String(a || '');
  const s2 = String(b || '');
  if (!s1 || !s2) return false;
  const b1 = Buffer.from(s1, 'utf8');
  const b2 = Buffer.from(s2, 'utf8');
  if (b1.length !== b2.length) return false;
  return crypto.timingSafeEqual(b1, b2);
}

function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function resolveSafeStoragePath(rootDir, rawKey) {
  let decoded = '';
  try {
    decoded = decodeURIComponent(String(rawKey || ''));
  } catch {
    return null;
  }
  if (!decoded || decoded.includes('\0') || decoded.includes('..') || path.isAbsolute(decoded)) {
    return null;
  }
  const base = path.resolve(rootDir);
  const target = path.resolve(base, decoded);
  if (target !== base && !target.startsWith(base + path.sep)) {
    return null;
  }
  return target;
}

module.exports = {
  ALLOWED_UPLOAD_EXTENSIONS,
  isAllowedUpload,
  safeEqualText,
  escapeXml,
  resolveSafeStoragePath
};
