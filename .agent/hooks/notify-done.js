#!/usr/bin/env node
// Stop hook. When the task that just ended edited project files, plays a sound and shows a
// message on screen for 10 seconds. The message box runs in a detached process, so this hook
// returns at once and never holds up the session. Windows only.
//
// NOTIFY_DRY_RUN=1 prints the PowerShell script instead of running it (used by the tests).
'use strict';

var fs = require('fs');
var path = require('path');
var childProcess = require('child_process');

var root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
var marker = path.join(root, '.agent', 'state', 'edit-pending');

// A borderless card in the bottom corner: fades in, holds, fades out, and closes at 10 seconds.
var SCRIPT = [
  'Add-Type -AssemblyName System.Windows.Forms',
  'Add-Type -AssemblyName System.Drawing',
  '[System.Media.SystemSounds]::Asterisk.Play()',
  '$area = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea',
  '$w = 360; $h = 96',
  '$f = New-Object System.Windows.Forms.Form',
  '$f.FormBorderStyle = \'None\'',
  '$f.StartPosition = \'Manual\'',
  '$f.Location = New-Object System.Drawing.Point(($area.Right - $w - 24), ($area.Bottom - $h - 24))',
  '$f.Size = New-Object System.Drawing.Size($w, $h)',
  '$f.TopMost = $true',
  '$f.ShowInTaskbar = $false',
  '$f.BackColor = [System.Drawing.Color]::FromArgb(22, 25, 34)',
  '$f.Opacity = 0',
  '$bar = New-Object System.Windows.Forms.Panel',
  '$bar.Dock = \'Right\'; $bar.Width = 5',
  '$bar.BackColor = [System.Drawing.Color]::FromArgb(129, 140, 248)',
  '$title = New-Object System.Windows.Forms.Label',
  '$title.Text = \'الوكيل 009\'',
  '$title.Font = New-Object System.Drawing.Font(\'Segoe UI Semibold\', 9.5)',
  '$title.ForeColor = [System.Drawing.Color]::FromArgb(165, 180, 252)',
  '$title.RightToLeft = \'Yes\'',
  '$title.Location = New-Object System.Drawing.Point(20, 16)',
  '$title.Size = New-Object System.Drawing.Size(300, 22)',
  '$body = New-Object System.Windows.Forms.Label',
  '$body.Text = \'تم انتهاء المهمة: التحديث جاهز للمراجعة\'',
  '$body.Font = New-Object System.Drawing.Font(\'Segoe UI\', 11)',
  '$body.ForeColor = [System.Drawing.Color]::FromArgb(238, 241, 246)',
  '$body.RightToLeft = \'Yes\'',
  '$body.Location = New-Object System.Drawing.Point(20, 42)',
  '$body.Size = New-Object System.Drawing.Size(316, 40)',
  '$f.Controls.Add($bar); $f.Controls.Add($title); $f.Controls.Add($body)',
  '$f.Add_Click({ $f.Close() })',
  '$sw = [System.Diagnostics.Stopwatch]::StartNew()',
  '$t = New-Object System.Windows.Forms.Timer',
  '$t.Interval = 40',
  '$t.Add_Tick({ $ms = $sw.ElapsedMilliseconds; if ($ms -lt 9600 -and $f.Opacity -lt 0.95) { $f.Opacity = [Math]::Min(0.95, $f.Opacity + 0.08) }; if ($ms -ge 9600) { $f.Opacity = [Math]::Max(0, $f.Opacity - 0.1) }; if ($ms -ge 10000) { $t.Stop(); $f.Close() } })',
  '$t.Start()',
  '[System.Windows.Forms.Application]::Run($f)'
].join('\n');

function main() {
  if (!fs.existsSync(marker)) { return; }
  fs.unlinkSync(marker);

  if (process.env.NOTIFY_DRY_RUN) {
    console.log(SCRIPT);
    return;
  }
  if (process.platform !== 'win32') { return; }

  // -EncodedCommand keeps the Arabic text intact on the command line.
  var encoded = Buffer.from(SCRIPT, 'utf16le').toString('base64');
  var child = childProcess.spawn('powershell', [
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded
  ], { detached: true, stdio: 'ignore', windowsHide: true });
  child.unref();
}

main();
