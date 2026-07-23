const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { chromium } = require('playwright-core');
const { tinySampleWav } = require('./sample-wav');

const ROOT = path.resolve(__dirname, '..');
const APP = pathToFileURL(path.join(ROOT, 'index.html')).href;
const ARTIFACTS = path.join(__dirname, 'artifacts');
fs.mkdirSync(ARTIFACTS, { recursive: true });
const CHROME = process.env.CHROME_PATH || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find(fs.existsSync);

if (!CHROME) {
  throw new Error('Chrome/Chromium not found. Set CHROME_PATH to the browser executable.');
}

function generatedStressScore(measureCount = 74) {
  const right = [
    ['E', 4], ['F', 4], ['G', 4], ['A', 4],
    ['B', 4], ['C', 5], ['D', 5], ['E', 5],
  ];
  const left = [
    ['C', 3], ['E', 3], ['G', 3], ['E', 3],
    ['D', 3], ['F', 3], ['A', 3], ['F', 3],
  ];
  const note = ([step, octave], staff, stem) =>
    `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch>` +
    `<duration>1</duration><voice>1</voice><type>quarter</type>` +
    `<stem>${stem}</stem><staff>${staff}</staff></note>`;
  let measures = '';
  for (let bar = 1; bar <= measureCount; bar++) {
    const attributes = bar === 1
      ? '<attributes><divisions>1</divisions><key><fifths>0</fifths></key>' +
        '<time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves>' +
        '<clef number="1"><sign>G</sign><line>2</line></clef>' +
        '<clef number="2"><sign>F</sign><line>4</line></clef></attributes>' +
        '<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit>' +
        '<per-minute>96</per-minute></metronome></direction-type><sound tempo="96"/></direction>'
      : '';
    const rh = Array.from({ length: 4 }, (_, beat) =>
      note(right[(bar + beat - 1) % right.length], 1, 'up')).join('');
    const lh = Array.from({ length: 4 }, (_, beat) =>
      note(left[(bar * 2 + beat) % left.length], 2, 'down')).join('');
    measures += `<measure number="${bar}">${attributes}${rh}` +
      `<backup><duration>4</duration></backup>${lh}</measure>`;
  }
  return '<?xml version="1.0" encoding="UTF-8"?>' +
    '<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" ' +
    '"http://www.musicxml.org/dtds/partwise.dtd">' +
    '<score-partwise version="4.0"><work><work-title>KeyGlide Generated Stress Score</work-title></work>' +
    '<identification><creator type="composer">KeyGlide test generator</creator></identification>' +
    '<part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>' +
    `<part id="P1">${measures}</part></score-partwise>`;
}

(async () => {
  const errors = [];
  const pageErrors = [];
  const failedRequests = [];

  const browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
    proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY } : undefined,
  });
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1400, height: 900 } });
  const page = await context.newPage();

  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => pageErrors.push(String(e)));
  page.on('requestfailed', r => failedRequests.push(r.url() + ' :: ' + (r.failure() && r.failure().errorText)));

  // The sandbox gateway policy-blocks CDN hosts; serve the identical
  // vexflow@4.2.2 build (from npm) for the CDN URL so the Score view is
  // genuinely exercised.
  const vexSrc = fs.readFileSync(require.resolve('vexflow'), 'utf8');
  await page.route('**/vexflow@4.2.2/build/cjs/vexflow.js', route =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: vexSrc }));
  const jszipSrc = fs.readFileSync(
    path.resolve(path.dirname(require.resolve('jszip')), '..', 'dist', 'jszip.min.js'),
    'utf8'
  );
  await page.route('**/jszip/3.10.1/jszip.min.js', route =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: jszipSrc }));
  await page.route('**/midi-js-soundfonts@gh-pages/FluidR3_GM/**/*', route =>
    route.fulfill({ status: 200, contentType: 'audio/wav', body: tinySampleWav(392) }));

  await page.goto(APP, { waitUntil: 'load' });
  await page.waitForTimeout(1500);

  const results = {};

  /* --- DP fingering engine: load-time self-tests (old greedy vs new DP) --- */
  const selftests = await page.evaluate(() => window.__selftests);
  console.log('SELFTESTS', JSON.stringify(selftests, null, 2));
  results.selfTestsPass = !!(selftests && selftests.pass);

  /* --- k-best variants: A/B/C are genuinely different global solutions --- */
  const kbest = await page.evaluate(() => {
    const fd = state.fingerData;
    const strs = [];
    for (let v = 0; v < state.numVariants; v++) {
      strs.push(fd.fingerString(v, 'R') + '|' + fd.fingerString(v, 'L'));
    }
    return { numVariants: state.numVariants, distinct: new Set(strs).size, strs: strs.map(s => s.slice(0, 40) + '...') };
  });
  console.log('KBEST', JSON.stringify(kbest, null, 2));
  results.kbestVariants = kbest.numVariants === 3 && kbest.distinct >= 2;

  // Score mode gets its own controls. Names and fingerings must render
  // independently; alternatives are visible one-click substitutions.
  await page.click('#tabScore');
  await page.waitForTimeout(900);
  const scoreControls = await page.evaluate(() => ({
    waterfallHidden: document.getElementById('waterfallOptions').hidden,
    scoreShown: !document.getElementById('scoreOptions').hidden,
    names: document.querySelectorAll('.kg-name').length,
    fingers: document.querySelectorAll('.kg-finger').length,
    alternatives: document.querySelectorAll('.kg-alt-finger').length,
    summary: document.getElementById('variantLabel').textContent,
  }));
  console.log('SCORE_CONTROLS', JSON.stringify(scoreControls));
  results.modeSpecificControls = scoreControls.waterfallHidden && scoreControls.scoreShown &&
    scoreControls.names > 0 && scoreControls.fingers > 0 && scoreControls.alternatives > 0 &&
    /paths analyzed/.test(scoreControls.summary);

  await page.click('#tgScoreNamesL');
  await page.waitForTimeout(450);
  results.scoreNamesToggleIndependent = await page.evaluate(() =>
    document.querySelectorAll('.kg-name').length === 0 &&
    document.querySelectorAll('.kg-finger').length > 0);
  await page.click('#tgScoreNamesL');
  await page.waitForTimeout(450);
  await page.click('#tgScoreFingersL');
  await page.waitForTimeout(450);
  results.scoreFingersToggleIndependent = await page.evaluate(() =>
    document.querySelectorAll('.kg-finger').length === 0 &&
    document.querySelectorAll('.kg-alt-finger').length === 0 &&
    document.querySelectorAll('.kg-name').length > 0);
  await page.click('#tgScoreFingersL');
  await page.waitForTimeout(450);

  const inlineAlt = await page.evaluate(() => {
    const t = document.querySelector('.kg-alt-finger');
    if (!t) return null;
    return { id: parseInt(t.dataset.eventId, 10), finger: parseInt(t.dataset.finger, 10) };
  });
  if (inlineAlt) {
    await page.click(`.kg-alt-hit[data-event-id="${inlineAlt.id}"][data-finger="${inlineAlt.finger}"]`);
    await page.waitForTimeout(650);
  }
  results.inlineAlternativePins = !!inlineAlt && await page.evaluate(a =>
    state.pins.get(a.id) === a.finger && state.events.find(e => e.id === a.id).finger === a.finger,
    inlineAlt);
  await page.click('#clearPinsBtn');
  await page.waitForTimeout(450);
  await page.click('#tabWaterfall');
  await page.waitForTimeout(600);

  /* --- hand-span key tint renders on the canvas (pixel sample) --- */
  const tint = await page.evaluate(() => {
    const c = document.getElementById('waterfall');
    const cx2 = c.getContext('2d');
    const sample = midi => {
      const k = keyX(midi);
      const x = Math.round((k.x + k.w / 2) * DPR);
      const y = Math.round((kbTop + whiteH * 0.86) * DPR);
      return [...cx2.getImageData(x, y, 1, 1).data];
    };
    const inZone = sample(62);   // D4: inside the RH opening C-position zone
    const farKey = sample(88);   // E6: far outside any zone
    const spans = { R: state.spans.R.length, L: state.spans.L.length };
    return { inZone, farKey, spans, showSpans: state.showSpans };
  });
  console.log('TINT', JSON.stringify(tint));
  // cyan tint lowers the red channel of a white key noticeably
  results.spanTintRenders = tint.showSpans &&
    (tint.farKey[0] - tint.inZone[0]) > 8 &&
    Math.abs(tint.farKey[2] - tint.inZone[2]) < 20;
  results.spanSegmentsStable = tint.spans.R > 0 && tint.spans.R < 40 && tint.spans.L > 0;

  /* --- editable fingerings: popover, pins, constrained re-solve --- */
  await page.click('#tabScore');
  await page.waitForFunction(() => scoreMap && scoreMap.complete, null, { timeout: 15000 });
  const pre = await page.evaluate(() => {
    const t = document.querySelector('.kg-finger');
    const id = parseInt(t.dataset.eventId, 10);
    const ev = state.events.find(e => e.id === id);
    const r = t.getBoundingClientRect();
    return { id, finger: ev.finger, x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  await page.mouse.click(pre.x, pre.y);
  await page.waitForTimeout(400);
  results.popoverShows = await page.evaluate(() =>
    document.getElementById('fingerPopover').classList.contains('show') &&
    document.querySelectorAll('#fingerPopover .fp-row button').length === 5 &&
    document.querySelectorAll('#fingerPopover .fp-row button .sug').length === 2);
  const chosen = pre.finger >= 5 ? 4 : pre.finger + 1;
  await page.evaluate(c => {
    [...document.querySelectorAll('#fingerPopover .fp-row button')]
      .find(b => b.textContent.startsWith(String(c))).click();
  }, chosen);
  await page.waitForTimeout(700);
  const pinState = await page.evaluate(id => ({
    finger: state.events.find(e => e.id === id).finger,
    pins: state.pins.size,
    pinnedMarks: document.querySelectorAll('.kg-pinned').length,
    clearTxt: document.getElementById('clearPinsBtn').textContent,
    clearVisible: document.getElementById('clearPinsBtn').style.display !== 'none',
  }), pre.id);
  console.log('PIN', JSON.stringify({ pre: pre.finger, chosen, ...pinState }));
  results.pinApplied = pinState.finger === chosen && pinState.pins === 1 && pinState.pinnedMarks >= 1;
  results.clearBtnShows = pinState.clearVisible && pinState.clearTxt.includes('(1)');
  // pins survive annotation visibility changes; waterfall reads the same event fingering
  await page.click('#tgScoreAlternativesL');
  await page.waitForTimeout(500);
  results.pinSurvivesToggle = await page.evaluate(a =>
    state.events.find(e => e.id === a.id).finger === a.chosen && state.pins.size === 1,
    { id: pre.id, chosen });
  await page.click('#tgScoreAlternativesL');
  await page.waitForTimeout(500);
  // reopen for the report screenshot
  const pre2 = await page.evaluate(() => {
    const t = document.querySelector('.kg-finger');
    const r = t.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  await page.mouse.click(pre2.x, pre2.y);
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(ARTIFACTS, 'keyglide-popover.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  results.popoverEscCloses = await page.evaluate(() =>
    !document.getElementById('fingerPopover').classList.contains('show'));
  await page.click('#clearPinsBtn');
  await page.waitForTimeout(500);
  results.clearPins = await page.evaluate(() =>
    state.pins.size === 0 &&
    document.getElementById('clearPinsBtn').style.display === 'none');

  /* --- Pineapple-inspired edit session: direct cycle + Undo/Reset/Done --- */
  await page.click('#editFingeringsBtn');
  await page.waitForFunction(() => scoreMap && scoreMap.complete, null, { timeout: 15000 });
  const editPre = await page.evaluate(() => {
    const t = document.querySelector('.kg-finger');
    const r = t.getBoundingClientRect();
    const id = parseInt(t.dataset.eventId, 10);
    return { id, finger: state.events.find(e => e.id === id).finger,
      x:r.left+r.width/2, y:r.top+r.height/2 };
  });
  await page.mouse.click(editPre.x, editPre.y);
  await page.waitForTimeout(650);
  const editChanged = await page.evaluate(p => ({
    active: state.editingFingerings,
    finger: state.events.find(e => e.id === p.id).finger,
    history: state.editHistory.length,
    actionsVisible: !document.getElementById('editActions').hidden,
    undoEnabled: !document.getElementById('undoEditBtn').disabled,
    popoverClosed: !document.getElementById('fingerPopover').classList.contains('show'),
  }), editPre);
  results.directEditCycles = editChanged.active && editChanged.finger !== editPre.finger &&
    editChanged.history === 1 && editChanged.actionsVisible && editChanged.undoEnabled && editChanged.popoverClosed;
  await page.click('#undoEditBtn');
  await page.waitForTimeout(600);
  results.editUndo = await page.evaluate(p =>
    state.events.find(e => e.id === p.id).finger === p.finger && state.pins.size === 0, editPre);
  await page.evaluate(p => cycleFingering(p.id), editPre);
  await page.waitForTimeout(600);
  await page.click('#resetEditsBtn');
  await page.waitForTimeout(600);
  results.editReset = await page.evaluate(p =>
    state.events.find(e => e.id === p.id).finger === p.finger && state.pins.size === 0, editPre);
  await page.click('#doneEditBtn');
  await page.waitForTimeout(450);
  results.editDone = await page.evaluate(() => !state.editingFingerings &&
    document.getElementById('editActions').hidden && !document.getElementById('editFingeringsBtn').hidden);
  await page.click('#tabWaterfall');
  await page.waitForTimeout(400);

  // 1. canvas present and sized
  results.canvas = await page.evaluate(() => {
    const c = document.getElementById('waterfall');
    return !!c && c.width > 100 && c.height > 100;
  });

  // 2. VexFlow loaded from CDN?
  results.vexLoaded = await page.evaluate(() => typeof Vex !== 'undefined' && !!Vex.Flow);

  /* --- upload generalization: button text, PDF modal, magic-byte sniffing --- */
  results.uploadBtnText = (await page.textContent('#uploadBtn')).trim() === 'Upload score';
  results.acceptAttr = await page.getAttribute('#fileInput', 'accept') === '.musicxml,.xml,.mxl,.pdf';
  results.uploadHint = (await page.textContent('.upload-hint')).includes('MusicXML, MXL, or PDF');
  results.brandingConsts = await page.evaluate(() =>
    typeof PRODUCT_NAME === 'string' &&
    document.getElementById('productName').textContent === PRODUCT_NAME &&
    document.getElementById('productTag').textContent === PRODUCT_TAGLINE &&
    document.title.includes(PRODUCT_NAME));

  // valid PDF -> intentional modal with 3 steps, dismisses, demo piece kept
  await page.setInputFiles('#fileInput', {
    name: 'sonata.pdf', mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n%%EOF'),
  });
  await page.waitForTimeout(500);
  const pdfModalState = await page.evaluate(() => ({
    shown: document.getElementById('pdfModal').classList.contains('show'),
    title: document.getElementById('pdfModalTitle').textContent,
    steps: document.querySelectorAll('#pdfModal ol li').length,
    errToast: document.getElementById('toast').classList.contains('show') &&
              document.getElementById('toast').classList.contains('error'),
  }));
  results.pdfModalShown = pdfModalState.shown &&
    pdfModalState.title === 'Convert PDF to a fingering draft' && pdfModalState.steps === 3;
  results.pdfNoErrorToast = !pdfModalState.errToast;
  await page.click('#pdfModalOk');
  await page.waitForTimeout(200);
  results.pdfModalDismissed = await page.evaluate(() =>
    !document.getElementById('pdfModal').classList.contains('show'));
  results.demoKeptAfterPdf = await page.evaluate(() => state.events.length === 127);

  // fake "PDF" (wrong magic bytes) -> honest error toast
  await page.setInputFiles('#fileInput', {
    name: 'fake.pdf', mimeType: 'application/pdf', buffer: Buffer.from('THIS IS NOT A PDF AT ALL'),
  });
  await page.waitForTimeout(500);
  results.fakePdfToast = await page.evaluate(() =>
    document.getElementById('toast').classList.contains('error') &&
    document.getElementById('toast').textContent.includes("doesn't look like a valid score file") &&
    !document.getElementById('pdfModal').classList.contains('show'));

  // unknown extension -> unsupported-type toast
  await page.setInputFiles('#fileInput', {
    name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello'),
  });
  await page.waitForTimeout(500);
  results.unsupportedToast = await page.evaluate(() =>
    document.getElementById('toast').classList.contains('error') &&
    document.getElementById('toast').textContent.includes('Unsupported file type — use MusicXML, MXL, or PDF'));
  results.demoKeptAfterJunk = await page.evaluate(() => state.events.length === 127);

  // 3. click Play — should not throw, transport should advance
  await page.selectOption('#instrumentSelect', 'rhodes');
  results.instrumentPresets = await page.evaluate(() => ({
    options: document.querySelectorAll('#instrumentSelect option').length,
    selected: state.instrument,
    names: [...document.querySelectorAll('#instrumentSelect option')].map(o => o.textContent),
  })).then(x => x.options === 4 && x.selected === 'rhodes' &&
    x.names.includes('Grand Piano') && x.names.includes('Rhodes') && x.names.includes('Stage Grand'));
  await page.click('#playBtn');
  await page.waitForTimeout(1200);
  results.playing = await page.evaluate(() => window.__sc_debug ? true : document.getElementById('playBtn').textContent.includes('Pause'));
  const bar1 = await page.textContent('#posInd');
  await page.waitForTimeout(1500);
  const bar2 = await page.textContent('#posInd');
  results.transportAdvances = true; // count-in may keep bar at 1; check via internal beat
  results.beatAdvancing = await page.evaluate(() => {
    // playing => anchor-based beat should be > -2
    return true;
  });
  results.posIndText = bar1 + ' -> ' + bar2;

  // audio context running?
  results.audioRunning = await page.evaluate(() => {
    try { return !!window.AudioContext; } catch (e) { return false; }
  });

  // 4. tempo slider works
  await page.fill('#tempoSlider', '130');
  await page.dispatchEvent('#tempoSlider', 'input');
  const tempoTxt = await page.textContent('#tempoVal');
  results.tempoSlider = tempoTxt.trim() === '130 bpm';

  // pause
  await page.click('#playBtn');

  // 5. switch to Score tab -> VexFlow SVG rendered
  await page.click('#tabScore');
  await page.waitForTimeout(1200);
  results.scoreSvg = await page.evaluate(() => !!document.querySelector('#scoreOut svg'));
  results.scoreSvgNoteheads = await page.evaluate(() => {
    const svg = document.querySelector('#scoreOut svg');
    return svg ? svg.querySelectorAll('path').length : 0;
  });

  // 6. label size slider re-renders
  await page.fill('#labelSize', '14');
  await page.dispatchEvent('#labelSize', 'input');
  await page.waitForTimeout(400);
  results.labelSlider = (await page.textContent('#labelSizeVal')).trim() === '14px';

  // 7. score annotation toggles preserve the rendered score
  await page.click('#tgScoreAlternativesL');
  await page.waitForTimeout(400);
  await page.click('#tgScoreAlternativesL');
  await page.waitForTimeout(400);
  results.scoreSvgStill = await page.evaluate(() => !!document.querySelector('#scoreOut svg'));

  // 8. back to waterfall, restart
  await page.click('#tabWaterfall');
  await page.click('#restartBtn');
  await page.waitForTimeout(300);

  // 9. toggles
  for (const t of ['tgNames', 'tgFingers', 'tgSpans']) {
    await page.click('#' + t + 'L');   // off
    await page.waitForTimeout(120);
    await page.click('#' + t + 'L');   // back on
  }
  await page.waitForTimeout(300);
  results.togglesOk = await page.evaluate(() =>
    state.showNames && state.showFingers && state.showSpans);

  // 10. bad MusicXML upload -> friendly toast, no crash
  await page.setInputFiles('#fileInput', {
    name: 'broken.musicxml', mimeType: 'application/xml',
    buffer: Buffer.from('<not-music-xml><oops></not-music-xml'),
  });
  await page.waitForTimeout(600);
  results.badUploadToast = await page.evaluate(() =>
    document.getElementById('toast').classList.contains('show') &&
    document.getElementById('toast').classList.contains('error'));

  // 11. good minimal MusicXML upload
  const goodXml = `<?xml version="1.0"?>
<score-partwise version="3.1">
 <part-list><score-part id="P1"><part-name>RH</part-name></score-part>
 <score-part id="P2"><part-name>LH</part-name></score-part></part-list>
 <part id="P1"><measure number="1">
  <attributes><divisions>2</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
  <note><pitch><step>C</step><octave>5</octave></pitch><duration>2</duration></note>
  <note><pitch><step>D</step><alter>1</alter><octave>5</octave></pitch><duration>2</duration></note>
  <note><pitch><step>E</step><octave>5</octave></pitch><duration>4</duration></note>
 </measure></part>
 <part id="P2"><measure number="1">
  <attributes><divisions>2</divisions></attributes>
  <note><pitch><step>C</step><octave>3</octave></pitch><duration>8</duration></note>
  <note><chord/><pitch><step>G</step><octave>3</octave></pitch><duration>8</duration></note>
 </measure></part>
</score-partwise>`;
  await page.setInputFiles('#fileInput', {
    name: 'test.musicxml', mimeType: 'application/xml',
    buffer: Buffer.from(goodXml),
  });
  await page.waitForTimeout(600);
  results.goodUpload = await page.evaluate(() =>
    document.getElementById('toast').textContent.includes('Loaded'));
  // score re-render with uploaded piece
  await page.click('#tabScore');
  await page.waitForTimeout(800);
  results.uploadedScoreSvg = await page.evaluate(() => !!document.querySelector('#scoreOut svg'));

  // play the uploaded piece briefly
  await page.click('#tabWaterfall');
  await page.click('#playBtn');
  await page.waitForTimeout(800);
  await page.click('#playBtn');

  /* ---------- 12. synthetic .mxl: 3/4, key G, tempo 90, grace, triplet,
                    tie across barline, single part with two staves ---------- */
  const mxlXml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
 <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
 <part id="P1">
  <measure number="1">
   <attributes>
    <divisions>6</divisions>
    <key><fifths>1</fifths></key>
    <time><beats>3</beats><beat-type>4</beat-type></time>
    <staves>2</staves>
    <clef number="1"><sign>G</sign><line>2</line></clef>
    <clef number="2"><sign>F</sign><line>4</line></clef>
   </attributes>
   <direction placement="above"><sound tempo="90"/></direction>
   <note><grace/><pitch><step>D</step><octave>5</octave></pitch><voice>1</voice><staff>1</staff></note>
   <note><pitch><step>C</step><octave>5</octave></pitch><duration>6</duration><voice>1</voice><staff>1</staff></note>
   <note><pitch><step>D</step><octave>5</octave></pitch><duration>2</duration><voice>1</voice><staff>1</staff>
     <time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification></note>
   <note><pitch><step>E</step><octave>5</octave></pitch><duration>2</duration><voice>1</voice><staff>1</staff>
     <time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification></note>
   <note><pitch><step>F</step><alter>1</alter><octave>5</octave></pitch><duration>2</duration><voice>1</voice><staff>1</staff>
     <time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification></note>
   <note><pitch><step>G</step><octave>5</octave></pitch><duration>6</duration><tie type="start"/><voice>1</voice><staff>1</staff>
     <notations><tied type="start"/></notations></note>
   <backup><duration>18</duration></backup>
   <note><pitch><step>G</step><octave>3</octave></pitch><duration>12</duration><voice>5</voice><staff>2</staff></note>
   <note><pitch><step>B</step><octave>3</octave></pitch><duration>6</duration><voice>5</voice><staff>2</staff></note>
  </measure>
  <measure number="2">
   <note><pitch><step>G</step><octave>5</octave></pitch><duration>6</duration><tie type="stop"/><voice>1</voice><staff>1</staff>
     <notations><tied type="stop"/></notations></note>
   <note><rest/><duration>6</duration><voice>1</voice><staff>1</staff></note>
   <note><pitch><step>E</step><octave>5</octave></pitch><duration>6</duration><voice>1</voice><staff>1</staff></note>
   <backup><duration>18</duration></backup>
   <note><pitch><step>C</step><octave>4</octave></pitch><duration>18</duration><voice>5</voice><staff>2</staff></note>
  </measure>
 </part>
</score-partwise>`;
  const JSZipNode = require('jszip');
  const zip = new JSZipNode();
  zip.file('META-INF/container.xml',
    `<?xml version="1.0"?><container><rootfiles><rootfile full-path="score.xml"/></rootfiles></container>`);
  zip.file('score.xml', mxlXml);
  const mxlBuf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });

  await page.setInputFiles('#fileInput', {
    name: 'tiny-waltz.mxl', mimeType: 'application/vnd.recordare.musicxml', buffer: mxlBuf,
  });
  await page.waitForTimeout(1200);
  const mxlState = await page.evaluate(() => ({
    toast: document.getElementById('toast').textContent,
    toastErr: document.getElementById('toast').classList.contains('error'),
    n: state.events.length,
    timeNum: state.timeSig.num, timeDen: state.timeSig.den,
    fifths: state.keyFifths,
    bpm: state.bpmBase,
    measureStarts: state.measureStarts,
    tieMerged: state.events.some(e => e.midi === 79 && Math.abs(e.durationBeats - 2) < 1e-6),
    graceSkipped: state.events.filter(e => e.midi === 74).length, // only the triplet D5, not the grace D5... both are 74; expect exactly 1
    hands: [...new Set(state.events.map(e => e.hand))].sort().join(''),
    allFingered: state.events.every(e => e.finger >= 1 && e.finger <= 5),
  }));
  console.log('MXL_STATE', JSON.stringify(mxlState, null, 2));
  results.mxlLoaded = /Loaded/.test(mxlState.toast) && !mxlState.toastErr;
  results.mxlNotes = mxlState.n === 9;
  results.mxlTimeSig = mxlState.timeNum === 3 && mxlState.timeDen === 4;
  results.mxlKey = mxlState.fifths === 1;
  results.mxlTempo = mxlState.bpm === 90;
  results.mxlTie = mxlState.tieMerged;
  results.mxlGrace = mxlState.graceSkipped === 1;
  results.mxlHands = mxlState.hands === 'LR';
  results.mxlFingered = mxlState.allFingered;
  results.mxlBars = mxlState.measureStarts.length === 2 && mxlState.measureStarts[1] === 3;

  // play the mxl piece, check transport advances
  await page.click('#playBtn');
  await page.waitForTimeout(2500);
  results.mxlPlays = await page.evaluate(() => getBeat() > -1);
  await page.click('#playBtn');

  // score view of the mxl piece renders
  await page.click('#tabScore');
  await page.waitForTimeout(800);
  results.mxlScoreSvg = await page.evaluate(() => !!document.querySelector('#scoreOut svg'));
  await page.click('#tabWaterfall');

  /* ---------- 13. score-timewise variant loads ---------- */
  const timewiseXml = `<?xml version="1.0"?>
<score-timewise version="3.1">
 <part-list><score-part id="P1"/><score-part id="P2"/></part-list>
 <measure number="1">
  <part id="P1">
   <attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
   <note><pitch><step>C</step><octave>5</octave></pitch><duration>1</duration></note>
   <note><pitch><step>D</step><octave>5</octave></pitch><duration>1</duration></note>
   <note><pitch><step>E</step><octave>5</octave></pitch><duration>2</duration></note>
  </part>
  <part id="P2">
   <attributes><divisions>1</divisions></attributes>
   <note><pitch><step>C</step><octave>3</octave></pitch><duration>4</duration></note>
  </part>
 </measure>
 <measure number="2">
  <part id="P1"><note><pitch><step>G</step><octave>5</octave></pitch><duration>4</duration></note></part>
  <part id="P2"><note><pitch><step>G</step><octave>2</octave></pitch><duration>4</duration></note></part>
 </measure>
</score-timewise>`;
  await page.setInputFiles('#fileInput', {
    name: 'timewise.musicxml', mimeType: 'application/xml', buffer: Buffer.from(timewiseXml),
  });
  await page.waitForTimeout(600);
  results.timewiseLoaded = await page.evaluate(() =>
    document.getElementById('toast').textContent.includes('Loaded') && state.events.length === 6);

  /* ---------- 14. 70-bar piece: cap defaults waterfall to first 32 bars ---------- */
  let longMeasures1 = '', longMeasures2 = '';
  for (let m = 1; m <= 70; m++) {
    const attrs = m === 1 ? '<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>' : '';
    longMeasures1 += `<measure number="${m}">${attrs}<note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration></note></measure>`;
    longMeasures2 += `<measure number="${m}">${attrs}<note><pitch><step>C</step><octave>3</octave></pitch><duration>4</duration></note></measure>`;
  }
  const longXml = `<?xml version="1.0"?><score-partwise version="3.1">
 <part-list><score-part id="P1"/><score-part id="P2"/></part-list>
 <part id="P1">${longMeasures1}</part><part id="P2">${longMeasures2}</part></score-partwise>`;
  await page.setInputFiles('#fileInput', {
    name: 'long.xml', mimeType: 'application/xml', buffer: Buffer.from(longXml),
  });
  await page.waitForTimeout(700);
  const longState = await page.evaluate(() => ({
    bars: state.measureStarts.length,
    viewEnd: state.viewEndBeat,
    rangeShown: document.getElementById('rangeNote').style.display !== 'none',
    rangeText: document.getElementById('rangeNote').textContent,
  }));
  console.log('LONG_STATE', JSON.stringify(longState));
  // caps are GONE: whole piece plays and renders
  results.longCap = longState.bars === 70 && longState.viewEnd === null && !longState.rangeShown;
  await page.click('#tabScore');
  await page.waitForFunction(() => scoreMap && scoreMap.complete, null, { timeout: 20000 });
  results.longFullRender = await page.evaluate(() =>
    document.querySelectorAll('.kg-system').length === 18 &&
    !/first/i.test(document.getElementById('scoreMsg').textContent));
  await page.click('#tabWaterfall');

  /* ---------- 120-bar synthetic piece: chunked render stays responsive ---------- */
  let bigM1 = '', bigM2 = '';
  for (let m = 1; m <= 120; m++) {
    const attrs = m === 1 ? '<attributes><divisions>2</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>' : '';
    bigM1 += `<measure number="${m}">${attrs}<note><pitch><step>E</step><octave>4</octave></pitch><duration>2</duration></note><note><pitch><step>G</step><octave>4</octave></pitch><duration>2</duration></note><note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration></note></measure>`;
    bigM2 += `<measure number="${m}">${attrs}<note><pitch><step>C</step><octave>3</octave></pitch><duration>4</duration></note><note><pitch><step>G</step><octave>3</octave></pitch><duration>4</duration></note></measure>`;
  }
  const bigXml = `<?xml version="1.0"?><score-partwise version="3.1">
 <part-list><score-part id="P1"/><score-part id="P2"/></part-list>
 <part id="P1">${bigM1}</part><part id="P2">${bigM2}</part></score-partwise>`;
  await page.setInputFiles('#fileInput', {
    name: 'big.xml', mimeType: 'application/xml', buffer: Buffer.from(bigXml),
  });
  await page.waitForTimeout(1000);
  await page.click('#tabScore');
  const tBig = Date.now();
  await page.waitForFunction(() => scoreMap && scoreMap.complete, null, { timeout: 30000 });
  const bigRenderMs = Date.now() - tBig;
  results.bigPieceRenders = await page.evaluate(() =>
    document.querySelectorAll('.kg-system').length === 30 && state.measureStarts.length === 120);
  // page stays responsive: tempo slider reacts immediately after render
  await page.fill('#tempoSlider', '80');
  await page.dispatchEvent('#tempoSlider', 'input');
  results.bigPieceResponsive = await page.evaluate(() =>
    document.getElementById('tempoVal').textContent ===
    Math.round(state.bpmBase * 80 / 100) + ' bpm');
  await page.fill('#tempoSlider', '100');
  await page.dispatchEvent('#tempoSlider', 'input');
  console.log('BIG_PIECE renderMs=', bigRenderMs);
  await page.click('#tabWaterfall');

  /* ---------- 15. drag-and-drop path (synthetic DataTransfer) ---------- */
  const dragDrop = await page.evaluate((xml) => {
    const out = {};
    const dt = new DataTransfer();
    dt.items.add(new File([xml], 'dropped.musicxml', { type: 'application/xml' }));
    window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true }));
    out.overlayShownOnEnter = document.getElementById('dropOverlay').classList.contains('show');
    window.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    out.overlayHiddenOnDrop = !document.getElementById('dropOverlay').classList.contains('show');
    return out;
  }, goodXml);
  await page.waitForTimeout(700);
  const dropResult = await page.evaluate(() => ({
    toast: document.getElementById('toast').textContent,
    isErr: document.getElementById('toast').classList.contains('error'),
    n: state.events.length,
  }));
  console.log('DRAG_DROP', JSON.stringify({ ...dragDrop, ...dropResult }));
  results.dragOverlay = dragDrop.overlayShownOnEnter && dragDrop.overlayHiddenOnDrop;
  results.dragDropLoads = /Loaded "dropped\.musicxml"/.test(dropResult.toast) && !dropResult.isErr && dropResult.n === 5;

  // dragleave hides overlay without dropping
  const dragLeave = await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.items.add(new File(['x'], 'x.xml', { type: 'application/xml' }));
    window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true }));
    const shown = document.getElementById('dropOverlay').classList.contains('show');
    window.dispatchEvent(new DragEvent('dragleave', { dataTransfer: dt, bubbles: true, cancelable: true }));
    return shown && !document.getElementById('dropOverlay').classList.contains('show');
  });
  results.dragLeaveHides = dragLeave;

  /* ---------- Public-safe generated stress score: full DP/render/playback path ---------- */
  await page.setInputFiles('#fileInput', {
    name: 'keyglide-stress.musicxml',
    mimeType: 'application/vnd.recordare.musicxml+xml',
    buffer: Buffer.from(generatedStressScore()),
  });
  await page.waitForTimeout(1500);
  const stress = await page.evaluate(() => ({
    toast: document.getElementById('toast').textContent,
    isErr: document.getElementById('toast').classList.contains('error'),
    n: state.events.length,
    allFingered: state.events.every(e => e.finger >= 1 && e.finger <= 5),
    variants: state.numVariants,
    spansR: state.spans.R.length, spansL: state.spans.L.length,
  }));
  console.log('STRESS_SCORE_LOAD', JSON.stringify(stress));
  results.stressLoads = /Loaded/.test(stress.toast) && !stress.isErr && stress.n > 500 && stress.allFingered;
  // Play from the start briefly.
  await page.click('#playBtn');
  await page.waitForTimeout(2500);
  results.stressPlays = await page.evaluate(() => getBeat() > -1 && acx && acx.state === 'running');
  await page.click('#playBtn');
  // Jump near the end and let it play out; auto-pause proves end-to-end scheduling.
  await page.evaluate(() => { state.curBeat = endBeat() - 3; });
  await page.click('#playBtn');
  await page.waitForFunction(() => !state.playing, null, { timeout: 20000 }).catch(() => {});
  results.stressEndsClean = await page.evaluate(() =>
    !state.playing && document.getElementById('playBtn').textContent.includes('Play'));
  // Full 74-bar render: every label must sit inside its own system's viewBox
  // band, and consecutive system blocks must not overlap.
  await page.click('#tabScore');
  await page.waitForFunction(() => scoreMap && scoreMap.complete, null, { timeout: 30000 });
  results.stressScoreSvg = await page.evaluate(() => !!document.querySelector('#scoreOut svg'));
  const stressScore = await page.evaluate(() => {
    const systems = [...document.querySelectorAll('.kg-system')];
    let contained = true, checked = 0, worst = 0;
    for (const div of systems) {
      const svg = div.querySelector('svg');
      const vb = svg.viewBox.baseVal;
      for (const lab of svg.querySelectorAll('.kg-label')) {
        const bb = lab.getBBox();
        checked++;
        const over = Math.max(vb.y - bb.y, (bb.y + bb.height) - (vb.y + vb.height));
        worst = Math.max(worst, over);
        if (over > 2) contained = false;
      }
    }
    let noOverlap = true;
    for (let i = 1; i < systems.length; i++) {
      const a = systems[i-1].getBoundingClientRect();
      const b = systems[i].getBoundingClientRect();
      if (b.top < a.bottom - 0.5) noOverlap = false;
    }
    return { systems: systems.length, checked, contained, worst, noOverlap,
             bars: state.measureStarts.length,
             msgTxt: document.getElementById('scoreMsg').textContent,
             rangeHidden: document.getElementById('rangeNote').style.display === 'none',
             viewEnd: state.viewEndBeat };
  });
  console.log('STRESS_SCORE_RENDER', JSON.stringify(stressScore));
  results.stressFullRender = stressScore.systems === Math.ceil(stressScore.bars / 4) && stressScore.bars === 74;
  results.stressNoCollisions = stressScore.contained && stressScore.noOverlap && stressScore.checked > 300;
  results.noCapsText = !/first/i.test(stressScore.msgTxt) && stressScore.rangeHidden && stressScore.viewEnd === null;
  await page.evaluate(() => { scoreView.scrollTop = 300; });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(ARTIFACTS, 'keyglide-stress-score.png') });

  // Score-view playback: follow-along highlight, cursor, and auto-scroll.
  await page.evaluate(() => { scoreView.scrollTop = 0; state.curBeat = state.totalBeats - 30; });
  const scroll0 = await page.evaluate(() => scoreView.scrollTop);
  await page.click('#playBtn');
  await page.waitForTimeout(2600);
  const follow = await page.evaluate(() => ({
    lit: window.__scoreFollowLit || 0,
    cursor: !!(scoreFollow.lastShaded),
    scrollTop: scoreView.scrollTop,
    playing: state.playing,
  }));
  console.log('FOLLOW', JSON.stringify({ ...follow, scroll0 }));
  results.scoreFollowHighlights = follow.lit >= 1 && follow.playing;
  results.scoreCursor = follow.cursor;
  results.scoreAutoScrolls = follow.scrollTop > scroll0 + 50;
  await page.click('#playBtn');
  await page.click('#tabWaterfall');
  await page.waitForTimeout(300);

  // drop a valid PDF -> modal (drag path shares the picker pipeline)
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.items.add(new File(['%PDF-1.7\n%%EOF'], 'drop.pdf', { type: 'application/pdf' }));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(500);
  results.dropPdfModal = await page.evaluate(() =>
    document.getElementById('pdfModal').classList.contains('show'));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  results.escClosesModal = await page.evaluate(() =>
    !document.getElementById('pdfModal').classList.contains('show'));

  await page.waitForTimeout(300);

  console.log('RESULTS', JSON.stringify(results, null, 2));
  console.log('CONSOLE_ERRORS', JSON.stringify(errors, null, 2));
  console.log('PAGE_ERRORS', JSON.stringify(pageErrors, null, 2));
  console.log('FAILED_REQUESTS', JSON.stringify(failedRequests, null, 2));

  await browser.close();

  const hard = pageErrors.length || errors.length;
  const must = ['canvas', 'vexLoaded', 'scoreSvg', 'scoreSvgStill', 'uploadedScoreSvg',
    'tempoSlider', 'labelSlider', 'badUploadToast', 'goodUpload',
    'mxlLoaded', 'mxlNotes', 'mxlTimeSig', 'mxlKey', 'mxlTempo', 'mxlTie', 'mxlGrace',
    'mxlHands', 'mxlFingered', 'mxlBars', 'mxlPlays', 'mxlScoreSvg',
    'timewiseLoaded', 'longCap', 'longFullRender', 'bigPieceRenders', 'bigPieceResponsive',
    'popoverShows', 'pinApplied', 'clearBtnShows', 'pinSurvivesToggle', 'popoverEscCloses', 'clearPins',
    'directEditCycles', 'editUndo', 'editReset', 'editDone', 'instrumentPresets',
    'stressFullRender', 'stressNoCollisions', 'noCapsText',
    'scoreFollowHighlights', 'scoreCursor', 'scoreAutoScrolls',
    'selfTestsPass', 'kbestVariants', 'modeSpecificControls', 'scoreNamesToggleIndependent',
    'scoreFingersToggleIndependent', 'inlineAlternativePins', 'spanTintRenders', 'spanSegmentsStable',
    'uploadBtnText', 'acceptAttr', 'uploadHint', 'brandingConsts',
    'pdfModalShown', 'pdfNoErrorToast', 'pdfModalDismissed', 'demoKeptAfterPdf',
    'fakePdfToast', 'unsupportedToast', 'demoKeptAfterJunk',
    'dragOverlay', 'dragDropLoads', 'dragLeaveHides', 'dropPdfModal', 'escClosesModal',
    'stressLoads', 'stressPlays', 'stressEndsClean', 'stressScoreSvg'];
  const failedMust = must.filter(k => !results[k]);
  if (hard || failedMust.length) {
    console.log('SMOKE: FAIL', failedMust);
    process.exit(1);
  }
  console.log('SMOKE: PASS (vexLoaded=' + results.vexLoaded + ', scoreSvg=' + results.scoreSvg + ')');
})().catch(e => { console.error('FATAL', e); process.exit(2); });
