// ELF portal push: pure functions shared by the scheduled job. Mirrors elf_sync.py (the school system's own maths).
// No I/O here, so it can be tested against the Python version.

export const EXAMS = ['Exam', 'Final Exam'];
export const NONCORE_DEFAULT = ['reading', 'creative arts', 'sports'];

export const round1 = (x) => (x === null || x === undefined ? null : Math.round((x + 1e-9) * 10) / 10);

export function getGrade(pct, scale) {
  if (pct === null || pct === undefined) return '—';
  const sorted = [...scale].sort((a, b) => b.min_percentage - a.min_percentage);
  for (const g of sorted) if (pct >= g.min_percentage) return g.grade;
  return 'F';
}

function avgScaled(assess, marks, sid, target) {
  let raw = 0, mx = 0, n = 0;
  for (const a of assess) {
    const s = marks.get(a.id + ':' + sid);
    if (s !== undefined && s !== null) { raw += Number(s); mx += Number(a.max_marks); n += 1; }
  }
  if (n === 0) return null;
  const ar = raw / n, am = mx / n;
  return am > 0 ? (ar / am) * target : 0.0;
}

export function subjectScores(subject, subAssess, marks, sid) {
  const mgMax = subject.mg_max || 50;
  const exMax = subject.ex_max || 50;
  let mg = avgScaled(subAssess.filter((a) => !EXAMS.includes(a.assessment_type)), marks, sid, mgMax);
  const ex = avgScaled(subAssess.filter((a) => EXAMS.includes(a.assessment_type)), marks, sid, exMax);
  if (subject.appears_only_post_midterm && mg === null && ex !== null) mg = ex;
  const total = mg === null && ex === null ? null : (mg || 0) + (ex || 0);
  return [mg, ex, total, mgMax, exMax];
}

export function competitionRanks(scored) {
  // scored: array of [key, value|null]. Highest first, ties share a rank, null gets no rank.
  const order = [...scored].sort((p, q) => {
    const pn = p[1] === null ? 1 : 0, qn = q[1] === null ? 1 : 0;
    if (pn !== qn) return pn - qn;
    return -(p[1] || 0) - -(q[1] || 0);
  });
  const ranks = new Map();
  let rank = 1, prev = null;
  order.forEach(([key, val], i) => {
    if (prev !== null && val !== null && val !== prev) rank = i + 1;
    ranks.set(key, val !== null ? rank : null);
    prev = val;
  });
  return ranks;
}

const levelOf = (x) => (x.level || '').toLowerCase();

function prepare(cls, students, subjects) {
  const subs = subjects
    .filter((s) => levelOf(s) === levelOf(cls) && s.is_active !== false)
    .map((s, i) => [s, i])
    .sort((a, b) => (a[0].sort_order || 99) - (b[0].sort_order || 99) || a[1] - b[1])
    .map((p) => p[0]);
  const roster = students.filter((s) => s.class_id === cls.id && s.status === 'Active' && !s.is_deleted);
  return { subs, roster };
}

export function rankMap(roster, subs, assessments, marks) {
  const bySubject = new Map(subs.map((s) => [s.id, assessments.filter((a) => a.subject_id === s.id)]));
  const scored = roster.map((st) => {
    let tot = 0, mx = 0;
    for (const s of subs) {
      const [, , total, mgm, exm] = subjectScores(s, bySubject.get(s.id), marks, st.id);
      if (total !== null) { tot += total; mx += mgm + exm; }
    }
    return [st.id, mx > 0 ? (tot / mx) * 100 : null];
  });
  return competitionRanks(scored);
}

export function computeClass(cls, assessments, marks, students, subjects, scale) {
  const { subs, roster } = prepare(cls, students, subjects);
  const bySubject = new Map(subs.map((s) => [s.id, assessments.filter((a) => a.subject_id === s.id)]));
  const termRank = rankMap(roster, subs, assessments, marks);
  const aRank = new Map();
  for (const a of assessments) {
    const sc = roster.filter((st) => marks.get(a.id + ':' + st.id) !== undefined && marks.get(a.id + ':' + st.id) !== null)
      .map((st) => [st.id, Number(marks.get(a.id + ':' + st.id))]);
    aRank.set(a.id, [competitionRanks(sc), sc.length]);
  }
  const out = [];
  for (const st of roster) {
    const rows = [];
    let totalScore = 0, totalMax = 0, any = false;
    subs.forEach((s, i) => {
      const [mg, ex, total, mgm, exm] = subjectScores(s, bySubject.get(s.id), marks, st.id);
      const maxTotal = mgm + exm;
      const pct = total !== null && maxTotal > 0 ? (total / maxTotal) * 100 : null;
      totalScore += total || 0;
      totalMax += maxTotal;
      any = any || total !== null;
      rows.push({ name: s.name, mark: round1(total), max: maxTotal, percentage: round1(pct), grade: getGrade(pct, scale),
        color: (i % 8) + 1, test_mark: round1(mg), exam_mark: round1(ex), test_max: mgm, exam_max: exm });
    });
    if (!any) continue;
    const overall = totalMax > 0 ? (totalScore / totalMax) * 100 : 0;
    const arows = [];
    for (const a of assessments) {
      const sc = marks.get(a.id + ':' + st.id);
      if (sc === undefined || sc === null) continue;
      const [ranks, n] = aRank.get(a.id);
      arows.push({ subject_id: a.subject_id, assessment_name: a.assessment_name, assessment_type: a.assessment_type ?? null,
        assessment_date: a.due_date || a.date || a.recorded_at || null, score: Number(sc), max_marks: Number(a.max_marks),
        rank: ranks.get(st.id) ?? null, class_size: n });
    }
    out.push({ student_code: st.student_code, class_id: cls.id, class_name: cls.name, report: { subjects: rows },
      total_marks: round1(totalScore), max_marks: totalMax, average: round1(overall), grade: getGrade(overall, scale),
      rank: termRank.get(st.id) ?? null, class_size: roster.length, assessments: arows });
  }
  return out;
}

export function computeAnnualClass(cls, termAssessments, marks, students, subjects, scale, noncore = []) {
  // termAssessments: { '1': [...], '2': [...], '3': [...] }
  const { subs, roster } = prepare(cls, students, subjects);
  const nc = new Set(noncore.map((n) => n.toLowerCase()));
  const all = Object.values(termAssessments).flat();
  const annualRank = rankMap(roster, subs, all, marks);
  const termRank = {};
  for (const [n, lst] of Object.entries(termAssessments)) termRank[n] = rankMap(roster, subs, lst, marks);
  const out = [];
  for (const st of roster) {
    const rows = [];
    let any = false;
    const termTot = {};
    for (const n of Object.keys(termAssessments)) termTot[n] = [0, 0];
    // A term counts for this learner only if they have at least one mark in it (joined late / left early => fair annual).
    const active = new Set();
    for (const [n, lst] of Object.entries(termAssessments)) {
      for (const s of subs) {
        const [, , t] = subjectScores(s, lst.filter((a) => a.subject_id === s.id), marks, st.id);
        if (t !== null) { active.add(n); break; }
      }
    }
    subs.forEach((s, i) => {
      const per = {};
      let sumT = 0, sumE = 0, sumTot = 0, sumMax = 0;
      const mgm = s.mg_max || 50, exm = s.ex_max || 50;
      for (const [n, lst] of Object.entries(termAssessments)) {
        const subA = lst.filter((a) => a.subject_id === s.id);
        const [mg, ex, total] = subjectScores(s, subA, marks, st.id);
        const pct = total !== null ? (total / (mgm + exm)) * 100 : null;
        per[n] = { test: round1(mg), exam: round1(ex), total: round1(total), percentage: round1(pct), grade: getGrade(pct, scale) };
        if (active.has(n)) {
          sumT += mg || 0; sumE += ex || 0; sumTot += total || 0; sumMax += mgm + exm;
          termTot[n][0] += total || 0; termTot[n][1] += mgm + exm;
        }
        any = any || total !== null;
      }
      const ap = sumMax > 0 ? (sumTot / sumMax) * 100 : null;
      rows.push({ name: s.name, group: nc.has((s.name || '').trim().toLowerCase()) ? 'non_core' : 'core', color: (i % 8) + 1,
        max: { test: mgm, exam: exm, total: mgm + exm }, terms: per,
        annual: { test: round1(sumT), exam: round1(sumE), total: round1(sumTot), max: sumMax, percentage: round1(ap), grade: getGrade(ap, scale) } });
    });
    if (!any) continue;
    const aScore = Object.values(termTot).reduce((a, v) => a + v[0], 0);
    const aMax = Object.values(termTot).reduce((a, v) => a + v[1], 0);
    const aPct = aMax > 0 ? (aScore / aMax) * 100 : 0;
    const terms = {};
    for (const [n, v] of Object.entries(termTot)) {
      terms[n] = { total: active.has(n) ? round1(v[0]) : null, max: v[1], percentage: v[1] > 0 ? round1((v[0] / v[1]) * 100) : null,
        rank: termRank[n].get(st.id) ?? null, class_size: roster.length };
    }
    out.push({ student_code: st.student_code, class_id: cls.id, class_name: cls.name,
      report: { subjects: rows, terms, annual: { total: round1(aScore), max: aMax, percentage: round1(aPct), grade: getGrade(aPct, scale),
        rank: annualRank.get(st.id) ?? null, class_size: roster.length }, conduct: null, second_sitting: null, decisions: { first: null, final: null } },
      total_marks: round1(aScore), max_marks: aMax, average: round1(aPct), grade: getGrade(aPct, scale),
      rank: annualRank.get(st.id) ?? null, class_size: roster.length, assessments: [] });
  }
  return out;
}

export function termNumber(term, yearTerms) {
  if ([1, 2, 3].includes(term.term_number)) return String(term.term_number);
  const n = (term.name || '').toLowerCase();
  for (const [w, num] of [['first', '1'], ['second', '2'], ['third', '3']]) if (n.includes(w)) return num;
  const m = n.match(/\b([123])\b/);
  if (m) return m[1];
  const ordered = [...yearTerms].sort((a, b) => String(a.start_date || '').localeCompare(String(b.start_date || '')) || a.id - b.id);
  return String(ordered.findIndex((t) => t.id === term.id) + 1);
}

// Student details for the portal, mapped from the production schema
// (guardians are linked to students through family_id or student_code; address, insurance and location sit on the student).
export function buildDetails(raw) {
  const students = raw.students; // include deleted ones: they are sent as Inactive so their QR stops working
  const byFamily = new Map(), byCode = new Map();
  for (const g of raw.guardians) {
    if (g.family_id != null) { if (!byFamily.has(g.family_id)) byFamily.set(g.family_id, []); byFamily.get(g.family_id).push(g); }
  }
  const gByCode = new Map();
  for (const g of raw.guardians) if (g.student_code) { if (!gByCode.has(g.student_code)) gByCode.set(g.student_code, []); gByCode.get(g.student_code).push(g); }
  const classes = raw.classes.filter((c) => c.is_active !== false)
    .map((c) => ({ id: c.id, name: c.name, level: c.level ?? null, sort_order: c.sort_order || 0 }));
  const known = new Set(classes.map((c) => c.id));
  const subjects = raw.subjects.filter((s) => s.is_active !== false)
    .map((s) => ({ id: s.id, name: s.name, level: s.level ?? null, mg_max: s.mg_max || 50, ex_max: s.ex_max || 50, sort_order: s.sort_order || 0 }));
  const rows = students.map((s) => {
    const linked = new Map();
    for (const g of byFamily.get(s.family_id) || []) linked.set(g.id, g);
    for (const g of gByCode.get(s.student_code) || []) linked.set(g.id, g);
    const gs = [...linked.values()].sort((a, b) => (b.is_primary ? 1 : 0) - (a.is_primary ? 1 : 0) || a.id - b.id);
    const pg = gs[0] || {};
    const gname = `${pg.first_name || ''} ${pg.last_name || ''}`.trim() || s.guardian_name || null;
    return {
      student: { student_code: s.student_code, first_name: s.first_name, last_name: s.last_name, gender: s.gender ?? null,
        class_id: known.has(s.class_id) ? s.class_id : null, guardian_name: gname,
        status: s.is_deleted ? 'Inactive' : s.status, date_of_birth: s.date_of_birth ?? null, birthplace: s.birthplace ?? null, nationality: s.nationality ?? null },
      private: { student_code: s.student_code, address: s.address ?? null, province: s.province || pg.province || null,
        district: s.district || pg.district || null, sector: s.sector || pg.sector || null, cell: s.cell || pg.cell || null,
        village: s.village || pg.village || null, medical_insurance: s.medical_insurance ?? null },
      guardians: gs.map((g) => ({ id: g.id * 100000 + s.id, student_code: s.student_code, guardian_type: g.guardian_type || 'Guardian',
        first_name: g.first_name, last_name: g.last_name, national_id: g.national_id ?? null, phone: g.phone ?? null,
        email: g.email ?? null, is_primary: !!g.is_primary, is_active: g.is_active !== false && !s.is_deleted })),
    };
  });
  return { classes, subjects, rows };
}
