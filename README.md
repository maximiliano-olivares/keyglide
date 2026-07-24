# KeyGlide

**Your sheet music, taught note by note.**

[Launch the live demo](https://maximiliano-olivares.github.io/keyglide/) ·
[Watch the 73-second walkthrough](media/keyglide-walkthrough.mp4) ·
[Read the product decisions](docs/decisions.md) ·
[Review the validation evidence](docs/qa.md)

KeyGlide is a piano-learning prototype that turns MusicXML or MXL sheet music
into an editable fingering draft, synchronized notation, and a finger-aware
waterfall. It is designed around a simple product belief: a learner should be
able to see the system's recommendation, substitute a fingering that better
fits their hand, and recover safely from a poor edit.

> Portfolio prototype. The fingering engine is an ergonomic draft
> generator, not expert ground truth or medical guidance.

![KeyGlide finger-aware waterfall with note names, fingerings, and hand spans](media/screenshots/keyglide-waterfall.jpg)

The walkthrough includes burned-in captions and is narrated with my verified
ElevenLabs voice clone. [Download the caption file](media/keyglide-walkthrough.srt).

## The problem

Sheet music tells learners what notes to play but often leaves the physical
question unanswered: which fingers and hand positions should they use?
Notation apps, falling-note tools, and static finger annotations each solve
part of the experience. They rarely combine editable fingering suggestions,
note names, hand-span guidance, and synchronized playback for a learner's own
score.

## What the prototype does

- Imports `.musicxml`, `.xml`, and compressed `.mxl` piano scores.
- Generates three globally optimized fingering paths per hand.
- Shows the primary fingering plus subdued one-click alternatives.
- Lets learners directly cycle ranked substitutions with Undo, Reset, and Done.
- Keeps note names and fingerings independently visible in Score mode.
- Shows note names, fingerings, hand spans, and upcoming shifts in Waterfall.
- Synchronizes transport position across Score and Waterfall.
- Offers sampled Grand Piano, Rhodes, and generic Stage Grand sounds with an
  offline synth fallback.
- Exposes an Evidence Lens describing what is real, inferred, and unknown.

## Product walkthrough

### Explainable score

Note names, primary fingerings, and subdued alternatives remain independently
visible on the learner's score.

![KeyGlide score view showing note names, primary fingerings, and alternatives](media/screenshots/keyglide-score.jpg)

### Reversible fingering edits

Edit mode lets a learner cycle ranked substitutions directly on the score,
then Undo, Reset, or finish the session with Done.

![KeyGlide fingering edit mode with Reset, Undo, and Done controls](media/screenshots/keyglide-edit-fingerings.jpg)

### Evidence Lens

The product states its decision contract, validation metric, guardrails, and
session-local evidence instead of presenting the recommendation as ground
truth.

![KeyGlide Evidence Lens describing the fingering decision contract and validation plan](media/screenshots/keyglide-evidence-lens.jpg)

## Try it

Use the [public GitHub Pages demo](https://maximiliano-olivares.github.io/keyglide/)
with the built-in public-domain Beethoven arrangement, or upload your own
MusicXML/MXL score.

To run the same static experience locally:

```bash
npm run serve:static
```

Open `http://127.0.0.1:8899`. Start with the built-in public-domain Beethoven
arrangement, or upload `fixtures/keyglide-demo.musicxml`.

For the optional PDF adapter:

```bash
npm install
npm run serve
```

Open the same URL. MusicXML/MXL works immediately. PDF conversion remains
disabled until an Audiveris-compatible executable is configured; see
`.env.example`. The public static demo does not claim PDF recognition.

## Product decisions

| Decision | Chosen path | Why |
|---|---|---|
| Recommendation language | Editable draft, not “correct fingering” | Multiple expert-valid solutions can exist |
| Local substitutions | Subdued alternatives plus a full 1–5 picker | Learners usually need to fix one awkward transition, not replace an entire score |
| Score controls | Separate Note names, Fingerings, and Alternatives | Prevents mode-specific controls from becoming no-ops and lets annotations coexist |
| PDF | Review-required server adapter | Recognition errors should not silently become practice guidance |
| Sounds | Grand, Rhodes, generic Stage Grand, synth fallback | Better playback without implying a licensed proprietary instrument |

Full rationale and rejected alternatives: [docs/decisions.md](docs/decisions.md).

## Evidence

The automated suite covers independent annotations, inline substitutions,
direct edit recovery, MusicXML/MXL parsing, sampled playback, full-score
rendering, responsive behavior, and the optional OMR service contract.

```bash
npm install
npm --prefix tests install
npm test
```

The release suite uses only original or generated fixtures. It creates a
74-bar synthetic stress score at runtime to test full rendering, label
collisions, playback completion, follow highlighting, and auto-scroll.

See [docs/qa.md](docs/qa.md) for verified scope and honest boundaries.

## Architecture

```text
MusicXML / MXL
      │
      ▼
score parser ──► fingering optimizer ──► editable constraints
      │                    │                       │
      └──────────► Score view ◄──── shared transport ───► Waterfall

PDF ──► optional local OMR adapter ──► review-required MusicXML
```

The prototype is a single static application for the core experience, plus an
optional Express adapter for PDF-to-MusicXML conversion.

## What I would validate next

- Whether beginner and intermediate learners keep, edit, or abandon suggested
  fingerings by passage type.
- Whether hand-size and ability inputs improve recommendations without adding
  onboarding burden.
- Whether teachers want to export pinned fingerings back into MusicXML.
- Which focused-practice loop—bars, phrases, or error-driven repetition—creates
  the most learning value.

## Documentation

- [Product requirements](docs/prd.md)
- [Product decisions and trade-offs](docs/decisions.md)
- [Verification report](docs/qa.md)
- [75-second demo script](docs/demo-script.md)
- [Repeatable demo-production guide](docs/demo-production.md)
- [Third-party acknowledgements](ACKNOWLEDGEMENTS.md)

Built by [Maximiliano Olivares](https://www.linkedin.com/in/maximilianoolivares/),
a Staff AI Product Manager focused on explainable AI, workflow orchestration,
and measurable user outcomes.
