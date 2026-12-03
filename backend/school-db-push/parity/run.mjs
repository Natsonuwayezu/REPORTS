import fs from 'fs';
import { computeClass, computeAnnualClass } from './compute.js';
const cases = JSON.parse(fs.readFileSync('cases.json', 'utf8'));
const clean = (v) => JSON.parse(JSON.stringify(v));
let bad = 0, checked = 0;
function diff(a, b, path = '') {
  if (a === b) return null;
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-9 ? null : `${path}: ${a} vs ${b}`;
  if (a === null || b === null || typeof a !== typeof b) return `${path}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`;
  if (typeof a === 'object') {
    const ka = Object.keys(a).sort(), kb = Object.keys(b).sort();
    if (JSON.stringify(ka) !== JSON.stringify(kb)) return `${path}: keys ${ka} vs ${kb}`;
    for (const k of ka) { const d = diff(a[k], b[k], path + '.' + k); if (d) return d; }
    return null;
  }
  return `${path}: ${a} vs ${b}`;
}
cases.forEach((c, i) => {
  const marks = new Map(c.marks.map(([a, s, v]) => [a + ':' + s, v]));
  const nc = ['s2', 's3'];
  const t = clean(computeClass(c.cls, c.term, marks, c.students, c.subjects, c.scale));
  const an = clean(computeAnnualClass(c.cls, c.termass, marks, c.students, c.subjects, c.scale, nc));
  for (const [got, exp, label] of [[t, c.exp_term, 'term'], [an, c.exp_ann, 'annual']]) {
    checked += exp.length;
    const d = diff(got, exp, label);
    if (d && bad < 8) { console.log('MISMATCH case', i, d); }
    if (d) bad++;
  }
});
console.log(bad === 0 ? `PARITY OK: ${cases.length} random schools, ${checked} student reports identical to the Python tool` : `${bad} mismatching cases`);
process.exit(bad ? 1 : 0);
