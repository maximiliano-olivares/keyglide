# Verification Report

**Verified:** July 23, 2026
**Release-candidate environment:** macOS, local Chrome, Node 24
**Status:** Browser and OMR contracts pass against the copied release candidate.

## Verified results

| Suite | Result | Evidence |
|---|---|---|
| KeyGlide browser regression | **Pass** | Every required interaction green; zero console errors, page errors, or failed requests |
| Generated long-score test | **Pass** | 592 notes, 74 bars, 19 systems, 1,195 labels checked, no label or system collisions |
| Score playback follow | **Pass** | Highlight, cursor, auto-scroll, and clean end-state verified |
| OMR service contract | **Pass** | Health, PDF validation, mock conversion, MusicXML response, and review header |

These pre-install checks reused the dependencies already installed in the
private source workspace. A fresh install and rerun from this repository remains
the final reproducibility gate before public release.

## Covered by the automated suite

- Independent Score controls for note names, fingerings, and alternatives.
- Inline alternative selection and full 1–5 fingering picker.
- Direct edit cycling with Undo, Reset, and Done.
- Grand Piano, Rhodes, Stage Grand, and Synth Piano presets.
- MusicXML and compressed MXL parsing.
- Timing, key, tempo, ties, grace notes, hands, and fingering generation.
- Full-score rendering without a fixed bar cap.
- Generated 74-bar stress score with more than 500 notes.
- Label containment, system collision checks, playback completion, follow
  highlighting, cursor behavior, and auto-scroll.
- Upload failure recovery and PDF fallback states.
- Optional OMR service health, PDF validation, mock conversion, review header,
  and output contract.

## Commands

```bash
npm install
npm --prefix tests install
npm test
```

## Public-safe test data

- `fixtures/keyglide-demo.musicxml` is an original two-measure exercise.
- The long score is generated in memory by `tests/keyglide.smoke.js`.
- Test screenshots are written to ignored `tests/artifacts/`.

## Honest boundaries

- The OMR adapter is tested against a mock Audiveris-compatible executable. A
  real Audiveris runtime and representative PDF corpus are not included.
- The fingering cost model generates an ergonomic draft; it is not an
  expert-ground-truth classifier and has not yet been validated with learners.
- Sampled sounds and notation libraries load from public CDNs on first use.
  Playback has an offline synth fallback, but Score mode needs VexFlow.
- Automated tests are regression evidence, not population accuracy or
  learning-outcome evidence.
