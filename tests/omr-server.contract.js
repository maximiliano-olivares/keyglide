'use strict';

const assert = require('assert');
const path = require('path');

process.env.AUDIVERIS_CMD = process.execPath;
process.env.AUDIVERIS_ARGS_JSON = JSON.stringify([path.join(__dirname, 'mock-audiveris.js')]);
process.env.KEYGLIDE_FIXTURE_MXL = path.resolve(__dirname, '..', 'fixtures', 'keyglide-demo.musicxml');
process.env.KEYGLIDE_OMR_TIMEOUT_MS = '10000';

const { app } = require('../server/keyglide-omr-server');

(async () => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const { port } = server.address();
  try {
    const health = await fetch(`http://127.0.0.1:${port}/api/omr/health`);
    assert.equal(health.status, 200);
    assert.equal((await health.json()).ready, true);

    const form = new FormData();
    form.append('score', new Blob([Buffer.from('%PDF-1.7\nmock score')], { type: 'application/pdf' }), 'score.pdf');
    const response = await fetch(`http://127.0.0.1:${port}/api/omr`, { method: 'POST', body: form });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-keyglide-review-required'), 'true');
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.ok(bytes.length > 1000, 'expected a non-empty MXL export');

    const invalid = new FormData();
    invalid.append('score', new Blob([Buffer.from('not a pdf')]), 'fake.pdf');
    const invalidResponse = await fetch(`http://127.0.0.1:${port}/api/omr`, { method: 'POST', body: invalid });
    assert.equal(invalidResponse.status, 400);
    console.log('OMR CONTRACT: PASS');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
})().catch(err => {
  console.error('OMR CONTRACT: FAIL', err);
  process.exitCode = 1;
});
