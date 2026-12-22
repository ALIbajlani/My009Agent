// Project quality profiles (V2 phase 05). A profile is what kind of project a folder holds, found
// from its files. It decides which checks run on the whole result after the last task:
//   projectCheck  the project's own tests: the request's taskCheck, or "npm test" when the project
//                 has a real test script
//   compat        the ES5 / React 15 / IE11 rules, only for an SPFx project, on the changed files
// Every check runs through the quality adapter, which starts fixed commands only.
'use strict';

var fs = require('fs');
var path = require('path');

var NAMES = ['base', 'python', 'nodejs', 'react', 'spfx'];
var COMPAT_FILES = /\.(ts|tsx|js|jsx|css|scss)$/;
// shortcut: the file names go on one command line, which Windows limits to about 32,000
// characters; check in batches when a build changes more files than this.
var MAX_COMPAT_FILES = 200;

function readPackage(folder) {
  try {
    var pkg = JSON.parse(fs.readFileSync(path.join(folder, 'package.json'), 'utf8'));
    return pkg && typeof pkg === 'object' ? pkg : null;
  } catch (err) { return null; }
}

function dependencies(pkg) { return Object.assign({}, pkg.dependencies, pkg.devDependencies); }

function has(folder, name) { return fs.existsSync(path.join(folder, name)); }

function detect(folder) {
  var pkg = readPackage(folder);
  if (pkg) {
    var deps = Object.keys(dependencies(pkg));
    if (has(folder, path.join('config', 'package-solution.json')) ||
        deps.some(function (name) { return name.indexOf('@microsoft/sp-') === 0; })) { return 'spfx'; }
    return deps.indexOf('react') !== -1 ? 'react' : 'nodejs';
  }
  if (has(folder, 'pyproject.toml') || has(folder, 'requirements.txt') || has(folder, 'setup.py')) { return 'python'; }
  return 'base';
}

// The check to use when the operator named none. Empty means there is nothing that can run.
function defaultCheck(folder) {
  var pkg = readPackage(folder);
  var script = pkg && pkg.scripts && pkg.scripts.test;
  if (typeof script !== 'string' || !script || /no test specified/.test(script)) { return ''; }
  // Tests that need packages fail for the wrong reason when the packages are not installed.
  if (Object.keys(dependencies(pkg)).length && !has(folder, 'node_modules')) { return ''; }
  return 'npm-test';
}

// The checks on the whole result. changedFiles are paths relative to the folder.
function checks(folder, request, changedFiles) {
  var list = [{ name: 'projectCheck', check: (request && request.taskCheck) || defaultCheck(folder) }];
  if (detect(folder) === 'spfx') {
    var files = (changedFiles || []).filter(function (file) { return COMPAT_FILES.test(file) && has(folder, file); });
    if (files.length) { list.push({ name: 'compat', check: 'compat', files: files.slice(0, MAX_COMPAT_FILES) }); }
  }
  return list;
}

module.exports = { NAMES: NAMES, detect: detect, checks: checks };
