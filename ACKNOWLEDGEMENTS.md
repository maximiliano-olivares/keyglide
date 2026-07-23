# Acknowledgements

## Software

- [VexFlow](https://github.com/0xfe/vexflow) 4.2.2 renders music notation and is
  available under the MIT License.
- [JSZip](https://github.com/Stuk/jszip) 3.10.1 reads compressed MusicXML (`.mxl`)
  files and is available under the MIT or GPLv3 License. KeyGlide uses it under
  the MIT option.
- [Express](https://expressjs.com/) and
  [Multer](https://github.com/expressjs/multer) support the optional local PDF
  conversion adapter and are available under the MIT License.
- Browser regression tests use
  [Playwright](https://github.com/microsoft/playwright), available under the
  Apache License 2.0.

## Sound samples

The sampled Grand Piano, Rhodes, and Stage Grand presets load instrument samples
from the FluidR3_GM soundfont through the midi-js-soundfonts distribution.
FluidR3_GM is credited to Frank Wen and distributed under
[Creative Commons Attribution 3.0](https://creativecommons.org/licenses/by/3.0/).
KeyGlide includes an offline synthesized fallback when those samples are
unavailable.

## Demo music

- The built-in melody is an original KeyGlide arrangement based on the
  public-domain “Ode to Joy” theme from Beethoven's Symphony No. 9.
- `fixtures/keyglide-demo.musicxml` is an original synthetic test exercise
  created for this prototype.

KeyGlide is an independent portfolio prototype and is not affiliated with the
projects, providers, or rights holders named above.
