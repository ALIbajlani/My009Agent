'use strict';
// Runs every *.test.js file in this folder. Each file exports an array of [name, fn] pairs;
// fn may return a promise. Run with Node 20 or newer: node test/run-all.js [filter]
const fs = require('fs');
const path = require('path');

(async () => {
  let passed = 0;
  let failed = 0;
  const only = process.argv[2];
  const files = fs.readdirSync(__dirname).filter(f => f.endsWith('.test.js') && (!only || f.includes(only))).sort();
  for (const file of files) {
    let cases;
    try {
      cases = require(path.join(__dirname, file));
    } catch (err) {
      failed++;
      console.log('FAIL  ' + file + ': could not load\n      ' + String(err.message).split('\n')[0]);
      continue;
    }
    for (const [name, fn] of cases) {
      try {
        await fn();
        passed++;
        console.log('PASS  ' + file + ': ' + name);
      } catch (err) {
        failed++;
        console.log('FAIL  ' + file + ': ' + name + '\n      ' + String(err.message).split('\n')[0]);
      }
    }
  }
  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  process.exitCode = failed ? 1 : 0;
})();
