# Product Decisions

| Decision | Chosen path | Alternative rejected | Why | Cost / risk |
|---|---|---|---|---|
| Flagship input | MXL/MusicXML first; optional server-backed PDF OMR | Fake client-side PDF recognition | Symbolic input is dependable; PDF needs a real recognition engine | PDF is unavailable on static-only hosting |
| PDF output | Require review before teaching | Generate fingerings immediately from raw OMR | Recognition errors can become harmful practice guidance | Adds one activation step |
| Fingering language | Draft, alternatives, and learner pins | “Correct fingering” | Multiple expert-valid solutions exist | Less magical marketing claim |
| Score annotations | Separate Note names, Fingerings, and Alternatives | Reuse Waterfall controls | Prevents Hand spans from becoming a score-view no-op and lets labels coexist | Adds a small view-specific control set |
| Alternative editing | Subdued inline substitutes plus full 1–5 menu | Cycle whole-score A/B/C drafts | Learners usually need to change one awkward note | Global path comparison becomes supporting evidence |
| Edit session | Direct ranked cycling with Undo, Reset, and Done | Always open a 1–5 popover | Matches notation-first editing while preserving safe recovery | Introduces a small mode boundary |
| Piano sounds | Sampled Grand, Rhodes, generic Stage Grand, synth fallback | Label a preset “Kurzweil” | Improves playback without implying a licensed proprietary sample bank | First play may briefly load samples |
| Test fixture | Original fixture plus generated 74-bar stress score | Publish an unverified copyrighted score | Preserves regression coverage without creating a rights risk | Less recognizable demo music |
| Data claims | Regression evidence labeled honestly | Accuracy headline | Automated fixtures do not represent learner outcomes | Less impressive but defensible |
