#!/usr/bin/env node
// Mission F9 — offline comparator: F7 identical-input gate + F9 per-update gate between two run JSONs
// (physical-capture.mjs or f3-determinism.mjs output). Usage: node gfx-audit/f9/compare-f9.mjs A.json B.json
import fs from 'node:fs';
import { compareInputGate } from '../f7/input-gate.mjs';
import { compareUpdateGate, combineGates } from './update-gate.mjs';

const [fa, fb] = process.argv.slice(2);
if (!fa || !fb) { console.error('usage: compare-f9.mjs A.json B.json'); process.exit(2); }
const A = JSON.parse(fs.readFileSync(fa, 'utf8')), B = JSON.parse(fs.readFileSync(fb, 'utf8'));
const f7 = compareInputGate(A.stress?.commandTrace, B.stress?.commandTrace);
const f9 = compareUpdateGate(A.f9, B.f9);
const c9 = combineGates(f7, f9);
console.log(JSON.stringify({ a: fa, b: fb, C9: c9.status, detail: c9.detail, earliestUpdateCall: c9.earliestUpdateCall, earliestLogicalStep: c9.earliestLogicalStep, earliestEventDiff: c9.earliestEventDiff, counts: f9.counts, f7Status: f7.status }, null, 2));
