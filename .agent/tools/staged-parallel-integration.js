'use strict';
// The staging engine of worker.js parallel-build: each task in its own worktree, merged on a staging branch.
// Only a trusted caller may supply execute(task, worktree).
var cp = require('child_process');
var fs = require('fs');
var path = require('path');
var TASKS = require('./task-decomposer.js');
var SCHEDULER = require('./safe-scheduler.js');
var GUARD = require('./worktree-file-guard.js');
var WT = require('./isolated-worktree-manager.js');
function git(dir, args) {
  var r = cp.spawnSync('git', ['-C', dir].concat(args), {encoding:'utf8', maxBuffer:16*1024*1024});
  if (r.error || r.status !== 0) throw Error('Git '+args[0]+' failed: '+(r.stderr || (r.error && r.error.message) || 'unknown'));
  return r.stdout.trim();
}
function safeName(value) {
  if (typeof value !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_-]{0,48}$/.test(value)) throw Error('Unsafe run ID');
  return value;
}
function ensureClean(repository) {
  if (git(repository,['status','--porcelain=v1','--untracked-files=all'])) throw Error('Repository must be clean');
  git(repository,['rev-parse','--verify','HEAD']);
}
async function run(plan, options) {
  options = options || {};
  if (typeof options.execute !== 'function') throw Error('execute callback required');
  if (!options.repository || !options.workspace) throw Error('repository and workspace required');
  var runId = safeName(options.runId);
  var repository = fs.realpathSync(options.repository);
  var workspace = path.resolve(options.workspace);
  if (fs.existsSync(workspace)) throw Error('Workspace already exists');
  ensureClean(repository);
  var tasks = TASKS.validate(plan);
  if (tasks.some(function(t){return !t.affectedFiles.length || t.affectedFiles.some(function(f){return !SCHEDULER.normalizeFile(f);});})) throw Error('Unsafe affectedFiles');
  var preview = SCHEDULER.preview(plan, options.maxParallel === undefined ? 2 : options.maxParallel);
  var byId = Object.fromEntries(tasks.map(function(t){return [t.id,t];}));
  if (tasks.some(function(t){return !/^[a-zA-Z][a-zA-Z0-9_-]{0,48}$/.test(t.id);})) throw Error('Unsafe task ID for branch');
  var stagingBranch = 'agent009/stage-'+runId;
  var stagingPath = path.join(workspace,'staging');
  var completed = [];
  fs.mkdirSync(workspace,{recursive:true});
  // Never touch the checked-out project branch. Leave staging worktree for inspection.
  WT.create(repository,stagingPath,stagingBranch,'HEAD');
  try {
    for (var wi=0; wi<preview.waves.length; wi++) {
      var ids = preview.waves[wi].tasks;
      var base = git(stagingPath,['rev-parse','HEAD']);
      var outcomes = await Promise.all(ids.map(async function(id) {
        var task = byId[id];
        var branch = 'agent009/'+runId+'-'+id;
        var dir = path.join(workspace,'task-'+id);
        try {
          WT.create(repository,dir,branch,base);
          var result = await options.execute(task,dir);
          if (!result || result.code !== 0) throw Error('Task process failed: '+id);
          var inspection = GUARD.check(dir,task.affectedFiles,repository);
          if (!inspection.ok) throw Error('Unauthorized changes in '+id+': '+inspection.unauthorized.join(', '));
          if (!inspection.changed.length) throw Error('Task made no changes: '+id);
          // Add only the declared files that changed. Naming a declared file that the task did
          // not create would make git refuse the whole add.
          git(dir,['add','-A','--'].concat(inspection.changed));
          var staged = git(dir,['diff','--cached','--name-only','-z']);
          if (!staged) throw Error('No staged changes: '+id);
          // Recheck index after staging, including symlinks and renamed paths.
          var finalCheck = GUARD.check(dir,task.affectedFiles,repository);
          if (!finalCheck.ok) throw Error('Unsafe staged changes: '+id);
          git(dir,['-c','user.name=Agent 009','-c','user.email=agent009@local','commit','-qm','task '+id]);
          return {id:id,commit:git(dir,['rev-parse','HEAD']),dir:dir,branch:branch,ok:true};
        } catch (error) {return {id:id,dir:dir,branch:branch,ok:false,error:error};}
      }));
      var failures = outcomes.filter(function(o){return !o.ok;});
      if (failures.length) throw Error('Wave '+(wi+1)+' failed: '+failures.map(function(o){return o.id+': '+o.error.message;}).join('; '));
      // Cherry-pick into staging only after the entire wave has passed verification.
      var waveStart = git(stagingPath,['rev-parse','HEAD']);
      var completedBeforeWave = completed.length;
      try {
      for (var oi=0;oi<outcomes.length;oi++) {
        var o=outcomes[oi];
        try {git(stagingPath,['-c','user.name=Agent 009','-c','user.email=agent009@local','cherry-pick',o.commit]);}
        catch (err) {
          try {git(stagingPath,['cherry-pick','--abort']);} catch (_) {}
          throw Error('Staging conflict for '+o.id+': '+err.message);
        }
        completed.push(o.id);
      }
      } catch (mergeError) {
        // Only reset the private staging worktree, never the project checkout.
        git(stagingPath,['reset','--hard',waveStart]);
        completed.splice(completedBeforeWave);
        throw mergeError;
      }
    }
    return {ok:true,stagingBranch:stagingBranch,stagingWorktree:stagingPath,completed:completed,mergedToProject:false};
  } catch (err) {
    err.stagingBranch=stagingBranch;
    err.stagingWorktree=stagingPath;
    err.completedTasks=completed.slice();
    throw err;
  }
}
module.exports = {run:run};
