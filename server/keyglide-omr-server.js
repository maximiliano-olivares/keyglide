'use strict';

const crypto = require('crypto');
const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const express = require('express');
const multer = require('multer');

const ROOT = path.resolve(__dirname, '..');
const MAX_PDF_BYTES = Number(process.env.KEYGLIDE_MAX_PDF_BYTES || 25 * 1024 * 1024);
const OMR_TIMEOUT_MS = Number(process.env.KEYGLIDE_OMR_TIMEOUT_MS || 5 * 60 * 1000);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PDF_BYTES, files: 1 },
});

function omrConfig() {
  const executable = process.env.AUDIVERIS_CMD || '';
  let baseArgs = [];
  if (process.env.AUDIVERIS_ARGS_JSON) {
    try {
      baseArgs = JSON.parse(process.env.AUDIVERIS_ARGS_JSON);
      if (!Array.isArray(baseArgs) || !baseArgs.every(v => typeof v === 'string')) throw new Error();
    } catch (_) {
      throw new Error('AUDIVERIS_ARGS_JSON must be a JSON array of strings.');
    }
  }
  return { executable, baseArgs };
}

function isPdf(buffer) {
  return buffer && buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-';
}

function runProcess(executable, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const cap = text => text.length > 12000 ? text.slice(-12000) : text;
    child.stdout.on('data', chunk => { stdout = cap(stdout + chunk); });
    child.stderr.on('data', chunk => { stderr = cap(stderr + chunk); });
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      reject(new Error('OMR conversion timed out.'));
    }, timeoutMs);
    child.on('error', err => { clearTimeout(timer); reject(err); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error('OMR engine exited with code ' + code + (stderr ? ': ' + stderr.trim() : '')));
    });
  });
}

async function findExport(dir) {
  const entries = await fsp.readdir(dir, { withFileTypes: true });
  const preferred = entries
    .filter(e => e.isFile() && /\.(mxl|musicxml|xml)$/i.test(e.name))
    .sort((a, b) => {
      const rank = name => /\.mxl$/i.test(name) ? 0 : /\.musicxml$/i.test(name) ? 1 : 2;
      return rank(a.name) - rank(b.name);
    });
  return preferred.length ? path.join(dir, preferred[0].name) : null;
}

async function convertPdf(buffer) {
  const { executable, baseArgs } = omrConfig();
  if (!executable) {
    const err = new Error('PDF conversion is not configured on this host. Set AUDIVERIS_CMD or upload MusicXML/MXL.');
    err.status = 503;
    throw err;
  }
  const jobDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'keyglide-omr-'));
  const inputPath = path.join(jobDir, crypto.randomUUID() + '.pdf');
  try {
    await fsp.writeFile(inputPath, buffer, { flag: 'wx', mode: 0o600 });
    const args = [
      ...baseArgs,
      '-batch', '-transcribe', '-export', '-output', jobDir, '--', inputPath,
    ];
    await runProcess(executable, args, OMR_TIMEOUT_MS);
    const outputPath = await findExport(jobDir);
    if (!outputPath) throw new Error('OMR completed without a MusicXML/MXL export.');
    const output = await fsp.readFile(outputPath);
    if (!output.length) throw new Error('OMR returned an empty score.');
    return output;
  } finally {
    await fsp.rm(jobDir, { recursive: true, force: true });
  }
}

const app = express();
app.disable('x-powered-by');
app.get('/api/omr/health', (_req, res) => {
  let configError = null;
  let ready = false;
  try { ready = Boolean(omrConfig().executable); } catch (err) { configError = err.message; }
  res.status(ready ? 200 : 503).json({ ready, engine: ready ? 'audiveris-compatible' : null, error: configError });
});
app.post('/api/omr', upload.single('score'), async (req, res, next) => {
  try {
    if (!req.file || !isPdf(req.file.buffer)) {
      return res.status(400).json({ error: 'Upload one valid PDF score.' });
    }
    const output = await convertPdf(req.file.buffer);
    res.set({
      'Content-Type': 'application/vnd.recordare.musicxml',
      'Content-Disposition': 'attachment; filename="keyglide-recognized.mxl"',
      'X-KeyGlide-Review-Required': 'true',
      'Cache-Control': 'no-store',
    });
    res.send(output);
  } catch (err) { next(err); }
});
app.use(express.static(ROOT, { extensions: ['html'] }));
app.use((err, _req, res, _next) => {
  const tooLarge = err && err.code === 'LIMIT_FILE_SIZE';
  const status = tooLarge ? 413 : (err.status || 500);
  const message = tooLarge ? 'PDF exceeds the configured size limit.' : (err.message || 'OMR conversion failed.');
  res.status(status).json({ error: message });
});

if (require.main === module) {
  const port = Number(process.env.PORT || 8899);
  app.listen(port, '127.0.0.1', () => {
    console.log('KeyGlide available at http://127.0.0.1:' + port);
    if (!process.env.AUDIVERIS_CMD) console.log('PDF OMR disabled: set AUDIVERIS_CMD to enable KeyGlide PDF conversion.');
  });
}

module.exports = { app, convertPdf, isPdf, omrConfig };
