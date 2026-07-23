'use strict';

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const outputIndex = args.indexOf('-output');
if (outputIndex < 0 || !args[outputIndex + 1]) process.exit(2);
const fixture = process.env.KEYGLIDE_FIXTURE_MXL;
if (!fixture || !fs.existsSync(fixture)) process.exit(3);
fs.copyFileSync(fixture, path.join(args[outputIndex + 1], 'recognized.mxl'));
