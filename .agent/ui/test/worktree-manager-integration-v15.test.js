'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');
const manager = require('../../tools/isolated-worktree-manager.js');
function git(cwd, args) {return cp.execFileSync('git', ['-C', cwd].concat(args), {encoding:'utf8'}).trim();}
test('create isolated worktree, reject wrong branch, reject dirty tree, remove clean matching tree', () => {
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'agent009-wt-'));
 const repo=path.join(tmp,'repo'); const wt=path.join(tmp,'wt');
 try {
  fs.mkdirSync(repo); git(repo,['init','-q']);
  fs.writeFileSync(path.join(repo,'seed.txt'),'seed');
  git(repo,['add','seed.txt']);
  git(repo,['-c','user.name=Test','-c','user.email=test@example.com','commit','-qm','initial']);
  const created=manager.create(repo,wt,'agent009-test-wt','HEAD');
  assert.equal(created.worktree,wt);
  assert.throws(()=>manager.remove(repo,repo,'agent009-test-wt'),/main repository/);
  assert.throws(()=>manager.remove(repo,wt,'wrong-branch'),/branch mismatch/);
  fs.writeFileSync(path.join(wt,'untracked.txt'),'change');
  assert.throws(()=>manager.remove(repo,wt,'agent009-test-wt'),/uncommitted changes/);
  fs.unlinkSync(path.join(wt,'untracked.txt'));
  assert.equal(manager.remove(repo,wt,'agent009-test-wt'),true);
  assert.equal(fs.existsSync(wt),false);
 } finally {fs.rmSync(tmp,{recursive:true,force:true});}
});
