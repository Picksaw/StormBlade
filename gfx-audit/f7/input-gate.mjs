// Mission F7 — identical-input gate.
//
// Compares two per-step command traces (baseline vs interpolation) recorded by
// gfx-audit/physical-capture.mjs (stress.commandTrace) and reports the earliest
// difference in: driver commands (movement, aim, blink, slash, chest choice) or
// the viewport/canvas layout inputs. Simulation-observed fields are compared
// separately and are NOT part of the gate: a sim difference is reported as the
// first divergence, while an input/layout difference marks the run INVALID.
//
// Every field is compared exactly (canonical JSON). Missing data is reported as
// UNAVAILABLE, never as a pass.

export const INPUT_FIELDS = ['idx', 'moveX', 'moveY', 'mouseX', 'mouseY', 'blink', 'slash', 'chestPickOpen', 'chestChoiceIdx', 'chestEventCount', 'chestLastOptions', 'chestLastChoiceId'];
export const LAYOUT_FIELDS = [
  'innerWidth', 'innerHeight', 'visualViewport', 'devicePixelRatio', 'canvasRect',
  'canvasBacking', 'canvasClientWidth', 'canvasClientHeight', 'appScale', 'simViewW', 'simViewH',
];
export const SIM_OBSERVED_FIELDS = ['throwEv', 'px', 'py', 'camX', 'camY'];

const canon = (v) => JSON.stringify(v === undefined ? null : v);

// Returns { status: 'PASS' | 'FAIL' | 'UNAVAILABLE', detail, firstInputDiff, firstSimDiff, steps }.
export function compareInputGate(baseTrace, interpTrace) {
  if (!Array.isArray(baseTrace) || !Array.isArray(interpTrace) || !baseTrace.length || !interpTrace.length) {
    return { status: 'UNAVAILABLE', detail: 'command trace missing in one or both modes', firstInputDiff: null, firstSimDiff: null, steps: 0 };
  }
  if (baseTrace.length !== interpTrace.length) {
    return {
      status: 'FAIL',
      detail: `command trace length differs: base=${baseTrace.length} interp=${interpTrace.length}`,
      firstInputDiff: { kind: 'length', base: baseTrace.length, interp: interpTrace.length },
      firstSimDiff: null, steps: Math.min(baseTrace.length, interpTrace.length),
    };
  }
  let firstInputDiff = null, firstSimDiff = null;
  for (let i = 0; i < baseTrace.length && !firstInputDiff; i++) {
    const a = baseTrace[i], b = interpTrace[i];
    if (!a.layout || !b.layout) {
      firstInputDiff = { kind: 'layout', step: a.idx, field: 'layout', base: a.layout ? 'present' : null, interp: b.layout ? 'present' : null, note: 'layout snapshot missing' };
      break;
    }
    // layout first: a layout difference is the upstream cause of any aim/command difference at the same step
    for (const k of LAYOUT_FIELDS) {
      if (canon(a.layout[k]) !== canon(b.layout[k])) { firstInputDiff = { kind: 'layout', step: a.idx, field: k, base: a.layout[k] ?? null, interp: b.layout[k] ?? null }; break; }
    }
    if (firstInputDiff) break;
    for (const k of INPUT_FIELDS) {
      if (canon(a[k]) !== canon(b[k])) { firstInputDiff = { kind: 'input', step: a.idx, field: k, base: a[k] ?? null, interp: b[k] ?? null }; break; }
    }
  }
  for (let i = 0; i < baseTrace.length && !firstSimDiff; i++) {
    const a = baseTrace[i], b = interpTrace[i];
    for (const k of SIM_OBSERVED_FIELDS) {
      if (canon(a[k]) !== canon(b[k])) { firstSimDiff = { step: a.idx, field: k, base: a[k] ?? null, interp: b[k] ?? null }; break; }
    }
  }
  const steps = baseTrace.length;
  if (firstInputDiff) {
    const where = firstInputDiff.kind === 'length' ? 'length' : `step ${firstInputDiff.step} field ${firstInputDiff.field}`;
    return {
      status: 'FAIL',
      detail: `INVALID (${firstInputDiff.kind} gate): first difference at ${where}: base=${canon(firstInputDiff.base)} interp=${canon(firstInputDiff.interp)}`,
      firstInputDiff, firstSimDiff, steps,
    };
  }
  return {
    status: 'PASS',
    detail: `${steps} steps: commands (${INPUT_FIELDS.join(',')}) and layout (${LAYOUT_FIELDS.join(',')}) identical between modes`
      + (firstSimDiff ? `; simulation diverged later at step ${firstSimDiff.step} field ${firstSimDiff.field} (not an input difference)` : '; simulation fields also identical'),
    firstInputDiff: null, firstSimDiff, steps,
  };
}
