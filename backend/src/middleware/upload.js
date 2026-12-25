// Photo uploads (multipart/form-data) saved to UPLOAD_DIR and served at /uploads.
//   router.post('/', uploadImages('photos', 4), (req, res) => { req.files -> [{ filename, ... }] })
// Store the public path in the database: `/uploads/${file.filename}` (use imageUrl() in the app).
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { UPLOAD_DIR } = require('../config');

const MAX_BYTES = 6 * 1024 * 1024;
const TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/heic': '.heic', 'image/heif': '.heic' };

const NOT_A_PHOTO = 'Only photos can be uploaded (JPEG, PNG, WebP or HEIC).';

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// The type sent with an upload is only a claim, so the first bytes of the saved file decide.
const HEIC_BRANDS = ['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'mif1', 'msf1'];
async function isPhoto(file) {
  const b = Buffer.alloc(12);
  const fh = await fs.promises.open(file.path);
  try {
    await fh.read(b, 0, 12, 0);
  } finally {
    await fh.close();
  }
  const text = (from, to) => b.toString('latin1', from, to);
  return (
    b.readUIntBE(0, 3) === 0xffd8ff ||
    b.readUInt32BE(0) === 0x89504e47 ||
    (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') ||
    (text(4, 8) === 'ftyp' && HEIC_BRANDS.includes(text(8, 12)))
  );
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => cb(null, `${Date.now().toString(36)}-${crypto.randomBytes(12).toString('hex')}${TYPES[file.mimetype] || ''}`),
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_BYTES },
  fileFilter: (_req, file, cb) => {
    if (TYPES[file.mimetype]) return cb(null, true);
    const err = new Error(NOT_A_PHOTO);
    err.status = 400;
    cb(err);
  },
});

// Accepts up to maxCount images in one field and turns upload problems into friendly 400s.
function uploadImages(fieldName, maxCount = 1) {
  const handler = upload.array(fieldName, maxCount);
  return (req, res, next) =>
    handler(req, res, async (err) => {
      if (!err) {
        const files = req.files || [];
        if ((await Promise.all(files.map(isPhoto))).every(Boolean)) return next();
        removeUploads(files);
        return res.status(400).json({ error: NOT_A_PHOTO });
      }
      if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: 'Each photo must be 6 MB or smaller.' });
      if (err.code === 'LIMIT_UNEXPECTED_FILE' || err.code === 'LIMIT_FILE_COUNT') {
        return res.status(400).json({ error: `You can upload up to ${maxCount} photo${maxCount === 1 ? '' : 's'}.` });
      }
      if (err.status === 400) return res.status(400).json({ error: err.message });
      next(err);
    });
}

// Deletes uploaded files, e.g. when a request fails validation after the upload.
function removeUploads(files = []) {
  for (const f of files) fs.rm(path.join(UPLOAD_DIR, path.basename(f.filename || f)), { force: true }, () => {});
}

// True when a stored path such as '/uploads/abc.jpg' points at a file that was really uploaded.
function uploadExists(p) {
  if (typeof p !== 'string' || !/^\/uploads\/[\w-]+(\.\w+)?$/.test(p)) return false;
  return fs.existsSync(path.join(UPLOAD_DIR, path.basename(p)));
}

module.exports = { uploadImages, removeUploads, uploadExists, UPLOAD_DIR };
