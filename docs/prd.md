# PRD — KeyGlide

**Author:** Maximiliano Olivares
**Status:** Portfolio release candidate

## 1. Problem Statement

Piano learners who bring their own repertoire can find notation and playback
tools, but they still have to answer the hardest physical question themselves:
which fingers and hand positions should they use? Static sheet music may omit
fingering; falling-note tools show timing but rarely connect finger numbers,
note names, hand spans, and editable score notation.

PDF is the input users naturally expect, but a PDF contains page images rather
than symbolic notes. Recognition errors can become incorrect practice guidance
if they are hidden. The product opportunity is an honest teaching pipeline:

`own score → symbolic review → editable fingering draft → synchronized score and finger-aware waterfall → focused practice`

## 2. User Persona

- **Primary:** beginner-to-intermediate self-directed pianist learning a
  specific song outside a closed lesson catalog.
- **Secondary:** piano teacher who wants a fast fingering draft that can be
  edited before sharing with a student.
- **Current workaround:** manually annotate a PDF, search for a performance
  video, enter the score into notation software, or use a waterfall that lacks
  fingering guidance.

## 3. Jobs to Be Done

- When I have sheet music for a song I want to learn, help me turn it into a
  playable practice guide without manually annotating every note.
- When a suggested fingering does not fit my hand or teacher's preference, let
  me change it and keep the surrounding sequence coherent.
- When I revise fingerings directly on the score, let me move quickly but
  recover safely from a poor choice.
- When I switch between notation and falling notes, keep timing, finger
  numbers, and hand positions synchronized.
- When recognition or fingering is uncertain, tell me what needs review before
  I practice the wrong thing.

## 4. Success Metrics

- **Activation:** share of valid MXL/MusicXML uploads that reach a rendered
  fingering draft.
- **PDF activation:** share of valid PDFs that reach a reviewable symbolic
  score when the OMR service is configured.
- **Time to first guided play:** landing/upload to playback with finger labels.
- **Fingering acceptance:** share of generated assignments kept after a
  complete practice session, segmented by passage type and experience level.
- **Correction burden:** median OMR corrections per page and fingering edits
  per 100 notes.
- **Practice value:** share of sessions that use both Score and Waterfall or
  complete a looped passage.
- **Guardrails:** parser failure rate, OMR review abandonment, inaccessible or
  unplayable fingering reports, and playback/render errors.

Prototype tests are regression evidence, not user-outcome results.

## 5. Requirements

### P0 — Symbolic score path

- Accept `.musicxml`, `.xml`, and `.mxl` with content sniffing and safe failure
  handling.
- Parse the first two relevant staves or parts, time/key/tempo, chords, ties,
  rests, pickup measures, and supported multi-voice timing.
- Render full scores without a fixed bar cap.
- Preserve the current score when a new upload fails.

### P0 — Explainable fingering

- Generate three globally optimized fingering paths per hand.
- Present the best path as the primary editable draft and show distinct fingers
  from the other paths as subdued inline alternatives.
- Let the learner select an inline alternative in one click or open the full
  1–5 menu, then re-optimize neighboring assignments under that constraint.
- Provide a direct edit session with ranked substitutions, Undo, Reset, and
  Done.
- Give Score and Waterfall separate annotation controls.
- Never label a path or substitution as objectively correct.
- Keep transport state synchronized across Score and Waterfall.
- Offer sampled Grand Piano, Rhodes, and generic Stage Grand presets plus an
  offline Synth Piano.

### P0 — PDF service path

- Detect real PDF content and submit it only when an OMR endpoint is available.
- Show converting, review-required, success, unavailable, invalid-output, and
  timeout states.
- Use an Audiveris-compatible server contract that returns MXL/MusicXML.
- Require review acknowledgment before generated fingerings are presented as
  practice guidance.
- Apply file-size limits, isolated temporary storage, explicit process
  invocation, timeout, and cleanup.
- On static hosting, explain that PDF recognition needs the companion service
  and keep MXL fully usable.

### P1 — Evidence Lens

- Show what is real, inferred, and unknown.
- Explain the fingering decision policy, current draft/pins, and session-local
  events.
- Never transmit analytics.

### Accessibility and responsive behavior

- Keyboard-operable tabs, dialogs, popovers, transport, and toggles.
- Visible focus and reduced-motion support.
- No horizontal overflow at 390, 768, or 1440 px.

## 6. Open Questions

- Which score types define the initial PDF corpus: clean digital piano scores,
  scans, lead sheets, or handwritten notation?
- What OMR error threshold warrants automatic progression versus mandatory
  correction?
- Does Audiveris's AGPL deployment model fit the intended hosted product, or
  should production use a licensed commercial OMR API?
- Should teachers be able to export pinned fingerings back into MusicXML?
- Which hand-size or ability inputs improve recommendations without creating
  burdensome onboarding?
- What focused-practice loop creates the most learning value next?
