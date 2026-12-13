// ============ Excel-выгрузка (ExcelJS): 6 стилизованных листов ============
import { db, e1rm, goalFor, MEALS } from './db.js';

const C = {
  head: 'FF1F3864',      // тёмно-синяя шапка
  headText: 'FFFFFFFF',
  zebra: 'FFF2F6FC',
  border: 'FFD9D9D9',
  over: 'FFFFC7CE', overText: 'FF9C0006',   // превышение КБЖУ
  pr: 'FFFFF2CC', prText: 'FF7F6000',       // PR
  good: 'FFE2EFDA', goodText: 'FF375623',   // цель выполнена
  total: 'FFDDEBF7',
};

const WD = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const mealName = k => MEALS.find(m => m.key === k)?.name || k;
const ruD = ds => { const d = new Date(ds + 'T12:00:00'); return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`; };
const ruFullDate = ds => { const d = new Date(ds + 'T12:00:00'); return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()} (${WD[(d.getDay() + 6) % 7]})`; };
const f1 = v => v == null ? '' : Math.round(v * 10) / 10;

function styleHeader(ws, rowIdx, cols) {
  const row = ws.getRow(rowIdx);
  row.font = { bold: true, color: { argb: C.headText }, size: 11 };
  row.height = 22;
  for (let i = 1; i <= cols; i++) {
    const c = row.getCell(i);
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.head } };
    c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    c.border = border();
  }
}
function border() {
  const b = { color: { argb: C.border }, style: 'thin' };
  return { top: b, left: b, bottom: b, right: b };
}
function styleBody(ws, firstRow, lastRow, cols, alignRight = []) {
  for (let r = firstRow; r <= lastRow; r++) {
    const row = ws.getRow(r);
    for (let i = 1; i <= cols; i++) {
      const c = row.getCell(i);
      c.border = border();
      if (r % 2 === 0) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.zebra } };
      if (alignRight.includes(i)) c.alignment = { horizontal: 'right' };
    }
  }
}
function setWidths(ws, widths) { widths.forEach((w, i) => ws.getColumn(i + 1).width = w); }

export async function buildWorkbook(from, to) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Фитнес-дневник';
  wb.created = new Date();

  // ---- данные ----
  const [dayLogs, foodEntries, workouts, sets, exercises, goals] = await Promise.all([
    db.dayLogs.toArray(), db.foodEntries.toArray(), db.workouts.toArray(),
    db.sets.toArray(), db.exercises.toArray(), db.goals.toArray(),
  ]);
  const exMap = new Map(exercises.map(e => [e.id, e]));
  const inRange = d => (!from || d >= from) && (!to || d <= to);
  const logs = dayLogs.filter(r => inRange(r.date)).sort((a, b) => (a.date < b.date ? -1 : 1));
  const food = foodEntries.filter(e => inRange(e.date)).sort((a, b) => (a.date < b.date ? 1 : -1));
  const wsets = sets.filter(s => inRange(s.date)).sort((a, b) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt - b.createdAt);
  const goalCache = new Map();
  const goalOf = async d => { if (!goalCache.has(d)) goalCache.set(d, await goalFor(d)); return goalCache.get(d); };

  // ---- пометки PR и номера подходов (до построения листов) ----
  // PR = побит рекорд всех тренировок СТРОГО раньше по дате (та же логика, что в экране тренировки)
  {
    const byEx = new Map();
    for (const s of wsets) {
      if (!byEx.has(s.exerciseId)) byEx.set(s.exerciseId, []);
      byEx.get(s.exerciseId).push(s);
    }
    for (const [exId, arr] of byEx) {
      const cw = !!exMap.get(exId)?.counterweight; // противовес: меньше вес = тяжелее
      const before = from ? sets.filter(s => s.exerciseId === exId && s.date < from) : [];
      let maxW = Math.max(0, ...before.map(s => s.weightKg));
      let maxE = Math.max(0, ...before.map(s => e1rm(s.weightKg, s.reps)));
      let minW = before.length ? Math.min(...before.map(s => s.weightKg)) : null;
      // по сессиям (датам): сначала пометить подходы сессии против прошлых рекордов, потом обновить рекорды
      let curDateS = null;
      const toApply = [];
      for (const s of arr) {
        if (s.date !== curDateS) {
          maxW = Math.max(maxW, ...toApply.map(x => x.weightKg));
          maxE = Math.max(maxE, ...toApply.map(x => e1rm(x.weightKg, x.reps)));
          minW = toApply.length ? Math.min(minW ?? Infinity, ...toApply.map(x => x.weightKg)) : minW;
          toApply.length = 0;
          curDateS = s.date;
        }
        // первая сессия упражнения (нет истории) не считается PR — как в экране тренировки
        s.__pr = cw
          ? (minW != null && s.weightKg < minW)
          : ((maxW > 0 || maxE > 0) && (s.weightKg > maxW || e1rm(s.weightKg, s.reps) > maxE));
        toApply.push(s);
      }
    }
    const counter = new Map();
    for (const s of wsets) {
      const k = s.workoutId + ':' + s.exerciseId;
      const n = (counter.get(k) || 0) + 1;
      counter.set(k, n);
      s.__idx = n;
    }
  }

  // ============ Лист 1: Сводка ============
  {
    const ws = wb.addWorksheet('Сводка', { views: [{ state: 'frozen', ySplit: 2 }] });
    const title = ws.addRow([`Фитнес-дневник · сводка за период ${from ? ruD(from) : 'начало'} — ${to ? ruD(to) : 'сейчас'} (сформирован ${new Date().toLocaleString('ru-RU')})`]);
    ws.mergeCells(1, 1, 1, 18);
    title.font = { bold: true, size: 13, color: { argb: 'FF1F3864' } };
    title.alignment = { horizontal: 'left', vertical: 'middle' };
    ws.getRow(1).height = 26;
    ws.columns = [10, 6, 9, 8, 9, 10, 10, 10, 7, 8, 8, 8, 8, 10, 8, 12, 12, 24].map(w => ({ width: w }));
    ws.addRow(['Дата', 'День', 'Вес, кг', 'Δ веса', 'Шаги', 'Цель шагов', 'Ккал', 'Цель ккал', '% ккал', 'Белки', 'Б цель', 'Жиры', 'Ж цель', 'Углеводы', 'У цель', 'Тренировка', 'Объём, кг', 'Заметки']);
    styleHeader(ws, 2, 18);

    // все дни диапазона, где есть хоть что-то
    const daySet = new Set([...logs.map(r => r.date), ...food.map(e => e.date), ...wsets.map(s => s.date)]);
    const logByDate = new Map(logs.map(r => [r.date, r]));
    const days = [...daySet].sort();
    let prevW = null;
    for (const d of days) {
      const log = logByDate.get(d);
      const fe = food.filter(e => e.date === d);
      const g = await goalOf(d);
      const kcal = fe.reduce((a, e) => a + (e.kcal || 0), 0);
      const p = fe.reduce((a, e) => a + (e.protein || 0), 0);
      const f = fe.reduce((a, e) => a + (e.fat || 0), 0);
      const cc = fe.reduce((a, e) => a + (e.carbs || 0), 0);
      const daySets = wsets.filter(s => s.date === d);
      const dayVol = daySets.reduce((a, s) => a + s.weightKg * s.reps, 0);
      const w = log?.bodyWeight ?? null;
      const d2 = new Date(d + 'T12:00:00');
      const row = ws.addRow([
        ruD(d), WD[(d2.getDay() + 6) % 7],
        w, prevW != null && w != null ? f1(w - prevW) : null,
        log?.steps ?? null, g.steps, Math.round(kcal), g.kcal,
        g.kcal ? Math.round(kcal / g.kcal * 100) / 100 : null,
        f1(p), g.protein, f1(f), g.fat, f1(cc), g.carbs,
        daySets.length ? `${new Set(daySets.map(s => s.exerciseId)).size} упр. × ${daySets.length} под.` : '',
        dayVol ? Math.round(dayVol) : null,
        log?.notes || '',
      ]);
      const rIdx = row.number;
      row.getCell(3).numFmt = '0.0';
      row.getCell(4).numFmt = '+0.0;-0.0;0.0';
      row.getCell(9).numFmt = '0%';
      void rIdx;
      [10, 11, 12, 13, 14, 15].forEach(i => row.getCell(i).numFmt = '0.0');
      row.getCell(17).numFmt = '# ##0';
      // подсветки
      if (g.kcal && kcal > g.kcal) { row.getCell(7).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.over } }; row.getCell(7).font = { bold: true, color: { argb: C.overText } }; }
      else if (g.kcal && kcal > 0 && kcal <= g.kcal * 1.02 && kcal >= g.kcal * 0.9) { row.getCell(7).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.good } }; }
      if (log?.steps && g.steps && log.steps >= g.steps) row.getCell(5).font = { bold: true, color: { argb: C.goodText } };
      if (w != null) prevW = w;
      void rIdx;
    }
    styleBody(ws, 3, ws.rowCount, 18, [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
    ws.autoFilter = { from: 'A2', to: { row: 2, column: 18 } };
  }

  // ============ Лист 2: Тренировки (по подходам) ============
  {
    const ws = wb.addWorksheet('Тренировки', { views: [{ state: 'frozen', ySplit: 1 }] });
    setWidths(ws, [17, 34, 11, 7, 10, 9, 11, 9, 24, 7]);
    ws.addRow(['Дата', 'Упражнение', 'Группа', '№', 'Вес, кг', 'Повторы', 'Объём, кг', 'e1RM', 'Настройки тренажёра', 'PR']);
    styleHeader(ws, 1, 10);
    if (!wsets.length) ws.addRow(['— нет подходов в периоде —']).getCell(1).font = { italic: true, color: { argb: 'FF808080' } };
    for (const s of wsets) {
      const ex = exMap.get(s.exerciseId);
      const st = s.machineSettings || {};
      const stTxt = [
        ...(ex?.settingsLabels || []).map((l, j) => st[j] != null && st[j] !== '' ? `${l} ${st[j]}` : '').filter(Boolean),
        st.twist != null && st.twist !== '' && st.twist !== 0 ? `Twist ${st.twist}` : '',
      ].filter(Boolean).join(', ');
      const isPR = s.__pr;
      const row = ws.addRow([
        ruFullDate(s.date), ex?.name || '?', ex?.muscleGroup || '',
        s.__idx ?? '', f1(s.weightKg), s.reps, f1(s.weightKg * s.reps), f1(e1rm(s.weightKg, s.reps)), stTxt, isPR ? 'PR' : '',
      ]);
      row.getCell(5).numFmt = '0.0';
      row.getCell(7).numFmt = '0.0';
      row.getCell(8).numFmt = '0.0';
      if (isPR) for (let i = 1; i <= 10; i++) row.getCell(i).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.pr } };
    }
    styleBody(ws, 2, ws.rowCount, 10, [4, 5, 6, 7, 8]);
    ws.autoFilter = { from: 'A1', to: { row: 1, column: 10 } };
  }

  // ============ Лист 3: Прогресс упражнений ============
  {
    const ws = wb.addWorksheet('Прогресс упражнений', { views: [{ state: 'frozen', ySplit: 1 }] });
    setWidths(ws, [17, 34, 9, 11, 9, 12, 11]);
    ws.addRow(['Дата', 'Упражнение', 'Подходов', 'Вес, кг*', 'e1RM', 'Объём, кг', 'Δ веса']);
    styleHeader(ws, 1, 7);
    const sessions = [];
    const key = new Set();
    for (const s of wsets) {
      const k = s.date + ':' + s.exerciseId;
      if (!key.has(k)) { key.add(k); sessions.push({ date: s.date, exerciseId: s.exerciseId }); }
    }
    const rowsBySession = sessions.map(ses => {
      const arr = wsets.filter(s => s.date === ses.date && s.exerciseId === ses.exerciseId);
      return {
        ...ses,
        n: arr.length,
        cw: !!exMap.get(ses.exerciseId)?.counterweight,
        top: Math.max(...arr.map(x => x.weightKg)),
        cwMin: Math.min(...arr.map(x => x.weightKg)),
        bestE: Math.max(...arr.map(x => e1rm(x.weightKg, x.reps))),
        vol: arr.reduce((a, x) => a + x.weightKg * x.reps, 0),
      };
    });
    let lastTop = new Map();
    for (const r of rowsBySession) {
      const metric = r.cw ? r.cwMin : r.top; // для противовеса прогресс = минимальный вес
      const prev = lastTop.get(r.exerciseId);
      const delta = prev != null ? f1(metric - prev) : null;
      lastTop.set(r.exerciseId, metric);
      const row = ws.addRow([ruFullDate(r.date), exMap.get(r.exerciseId)?.name || '?', r.n,
        f1(metric), r.cw ? '—' : f1(r.bestE), r.cw ? '—' : Math.round(r.vol), delta]);
      row.getCell(4).numFmt = '0.0';
      row.getCell(5).numFmt = '0.0';
      row.getCell(6).numFmt = '# ##0';
      row.getCell(7).numFmt = '+0.0;-0.0;0.0';
      // улучшение: обычные — рост веса, противовес — снижение
      const better = r.cw ? delta < 0 : delta > 0;
      const worse = r.cw ? delta > 0 : delta < 0;
      if (delta != null) row.getCell(7).font = { bold: true, color: { argb: better ? C.goodText : worse ? C.overText : 'FF404040' } };
    }
    if (!rowsBySession.length) ws.addRow(['— нет тренировок в периоде —']).getCell(1).font = { italic: true, color: { argb: 'FF808080' } };
    styleBody(ws, 2, ws.rowCount, 7, [3, 4, 5, 6, 7]);
    if (rowsBySession.some(r => r.cw)) {
      const note = ws.addRow(['* для тренажёров с противовесом (гравитрон) — минимальный выбранный вес: чем он меньше, тем тяжелее упражнение; e1RM и объём для них не считаются']);
      note.getCell(1).font = { italic: true, color: { argb: 'FF808080' } };
    }
    ws.autoFilter = { from: 'A1', to: { row: 1, column: 7 } };
  }

  // ============ Лист 4: Питание ============
  {
    const ws = wb.addWorksheet('Питание', { views: [{ state: 'frozen', ySplit: 1 }] });
    setWidths(ws, [17, 11, 30, 9, 9, 8, 8, 8]);
    ws.addRow(['Дата', 'Приём', 'Что съедено', 'Граммы', 'Ккал', 'Белки', 'Жиры', 'Углеводы']);
    styleHeader(ws, 1, 8);
    for (const e of food) {
      const row = ws.addRow([ruFullDate(e.date), mealName(e.meal), e.name, e.grams ?? '', e.kcal ?? 0, f1(e.protein), f1(e.fat), f1(e.carbs)]);
      [6, 7, 8].forEach(i => row.getCell(i).numFmt = '0.0');
    }
    if (!food.length) ws.addRow(['— нет записей питания в периоде —']).getCell(1).font = { italic: true, color: { argb: 'FF808080' } };
    styleBody(ws, 2, ws.rowCount, 8, [4, 5, 6, 7, 8]);
    ws.autoFilter = { from: 'A1', to: { row: 1, column: 8 } };
  }

  // ============ Лист 5: Замеры ============
  {
    const ws = wb.addWorksheet('Замеры и вес', { views: [{ state: 'frozen', ySplit: 1 }] });
    setWidths(ws, [17, 10, 10, 10, 10, 30]);
    ws.addRow(['Дата', 'Вес, кг', 'Талия, см', 'Грудь, см', 'Бёдра, см', 'Заметки']);
    styleHeader(ws, 1, 6);
    for (const r of logs) {
      if (r.bodyWeight == null && r.waist == null && r.chest == null && r.hips == null && !r.notes) continue;
      const row = ws.addRow([ruFullDate(r.date), f1(r.bodyWeight), f1(r.waist), f1(r.chest), f1(r.hips), r.notes || '']);
      [2, 3, 4, 5].forEach(i => row.getCell(i).numFmt = '0.0');
    }
    styleBody(ws, 2, ws.rowCount, 6, [2, 3, 4, 5]);
    ws.autoFilter = { from: 'A1', to: { row: 1, column: 6 } };
  }

  // ============ Лист 6: Справочники ============
  {
    const ws = wb.addWorksheet('Справочники');
    setWidths(ws, [30, 12, 12, 7, 9, 22, 9]);
    ws.addRow(['Упражнения (каталог на дату выгрузки)']);
    ws.getRow(1).font = { bold: true, size: 12, color: { argb: 'FF1F3864' } };
    ws.addRow(['Название', 'Группа', 'Оборудование', 'Шаг, кг', 'Twist', 'Настройки', 'Архив']);
    styleHeader(ws, 2, 7);
    for (const e of exercises.sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))) {
      ws.addRow([e.name, e.muscleGroup, e.equipment, e.step, e.twist ? 'да' : '', (e.settingsLabels || []).join(', '), e.archived ? 'да' : '']);
    }
    styleBody(ws, 3, ws.rowCount, 7);
    ws.addRow([]);
    const gt = ws.addRow(['История целей (действуют с даты)']);
    gt.font = { bold: true, size: 12, color: { argb: 'FF1F3864' } };
    const gHeadRow = gt.number + 1;
    ws.addRow(['Действует с', 'Ккал', 'Белки, г', 'Жиры, г', 'Углеводы, г', 'Шаги/день', 'Целевой вес']);
    styleHeader(ws, gHeadRow, 7);
    for (const g of goals.sort((a, b) => (a.from < b.from ? 1 : -1))) {
      ws.addRow([ruD(g.from), g.kcal, g.protein, g.fat, g.carbs, g.steps, g.targetWeight ?? '']);
    }
    styleBody(ws, gHeadRow + 1, ws.rowCount, 7, [2, 3, 4, 5, 6, 7]);
  }

  return wb;
}

export async function buildAndDownload(from, to) {
  const wb = await buildWorkbook(from, to);
  const buf = await wb.xlsx.writeBuffer();
  const name = `fitness_${from ? from.replace(/-/g, '.') : 'начало'}_${to ? to.replace(/-/g, '.') : 'сейчас'}.xlsx`;
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  return { blob, name };
}
