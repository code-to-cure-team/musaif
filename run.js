#!/usr/bin/env node
/* Runs every automated suite in Node. Exit code 1 if anything fails. */
'use strict';
const path = require('path');
const nlu = require('../src/recognition/nlu.js');
require('../src/recognition/model.js'); require('../data/nlu-model.js'); require('../data/nlu-dataset.js');   // AI layer
const { evaluate } = require('./evaluate.js');
const cases = require('./cases-recognition.js');
const suites = [];

function report(name, rows) {
  const ok = rows.filter((r) => r.ok).length;
  suites.push({ name, ok, total: rows.length });
  console.log(`\n[${name}] ${ok}/${rows.length}`);
  rows.filter((r) => !r.ok).forEach((r) => console.log('  FAIL', r.id || '', JSON.stringify(r.t || r.name), r.err || '',
    r.expected ? '\n    expected ' + JSON.stringify(r.expected) + '\n    got      ' + JSON.stringify(r.got) : ''));
}

report('Recognition – core phrases', evaluate(nlu.parse, cases.core).rows);
report('Recognition – safety cases', evaluate(nlu.parse, cases.safety).rows);
report('Clock', require('./test-clock.js').run());
const optional = ['./test-engine.js', './test-guidance.js', './test-report.js', './test-or.js', './test-safety-content.js', './test-model.js', './test-traycount.js', './test-vision.js', './test-session.js'];
optional.forEach((p) => { try { const m = require(p); report(m.title, m.run()); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; } });

const fail = suites.some((s) => s.ok !== s.total);
console.log('\n' + suites.map((s) => `${s.ok === s.total ? 'PASS' : 'FAIL'}  ${s.name}: ${s.ok}/${s.total}`).join('\n'));
process.exit(fail ? 1 : 0);
