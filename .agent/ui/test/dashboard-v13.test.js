'use strict';
var assert=require('assert');
var fs=require('fs');
var path=require('path');
var vm=require('vm');
var html=fs.readFileSync(path.join(__dirname,'..','dashboard.html'),'utf8');
var css=fs.readFileSync(path.join(__dirname,'..','dashboard.css'),'utf8');
var checks=[
 ['full request detail dialog',function(){assert(html.indexOf('id="detail-dialog"')>=0);assert(html.indexOf('function showDetail(id)')>=0)}],
 ['long mixed-language titles are truncated safely',function(){assert(html.indexOf('function short(v,n)')>=0);assert(html.indexOf('class="truncate-title"')>=0||html.indexOf('truncate-title')>=0);assert(css.indexOf('unicode-bidi:plaintext')>=0)}],
 ['honest missing data states',function(){assert(html.indexOf('function emptyState(')>=0);assert(html.indexOf('التتبع المستقل غير متاح')>=0)}],
 ['agent cards never invent counts',function(){assert(html.indexOf('Array.isArray(a.agents)?a.agents:[]')>=0);assert(html.indexOf('a.tracked?num(a.count)')>=0)}],
 ['dashboard inline script parses',function(){var script=html.match(/<script>([\s\S]*?)<\/script>/);assert(script);new vm.Script(script[1])}]
];
var fails=0;checks.forEach(function(t){try{t[1]();console.log('PASS '+t[0])}catch(e){fails++;console.error('FAIL '+t[0]+' '+e.message)}});console.log('\n'+(checks.length-fails)+' passed, '+fails+' failed');if(fails)process.exitCode=1;
