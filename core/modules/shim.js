// A LEGACY shim is a one-line re-export left at an old src/ path when a domain moved into modules/<name>/
// (first line: "// LEGACY: moved to modules/<name>/..."). The src/ discovery skips them so a moved domain is
// registered only once, by its module manifest.
const fs = require('fs');

const MARKER = /^\/\/ LEGACY: moved to modules\//;

/** True when the file starts with the "moved to modules/" LEGACY marker. */
const isModuleShim = (file) => {
  try {
    return MARKER.test(fs.readFileSync(file, 'utf8').split('\n', 1)[0]);
  } catch {
    return false;
  }
};

module.exports = { isModuleShim };
