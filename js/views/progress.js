// ============ Прогресс: графики упражнений, веса тела, шагов ============
import { db, e1rm, MUSCLES, goalFor, getSettings } from '../db.js';
import { el, $, $$, esc, toast, openSheet, fmtNum, round1, ruDate, addDaysStr, todayStr, weekDates } from '../util.js';
import { registerCleanup } from '../app.js';
import { icon } from '../icons.js';

let mode = 'exercise'; // exercise | weight | steps
let exerciseId = null;
const charts = [];

function chartBase() {
  const cs = getComputedStyle(document.documentElement);
  const grid = cs.getPropertyValue('--line-soft').trim() || 'rgba(128,128,128,.12)';
  const text = cs.getPropertyValue('--muted').trim();
  const mono = '"JetBrains Mono", monospace';
  return {
    responsive: true, maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: { legend: { labels: { color: text, boxWidth: 12, boxHeight: 3, font: { family: mono, size: 11 } } } },
    scales: {
      x: { grid: { color: grid }, ticks: { color: text, maxRotation: 0, autoSkipPadding: 16, font: { family: mono, size: 10 } } },
      y: { grid: { color: grid }, ticks: { color: text, font: { family: mono, size: 10 } }, beginAtZero: false },
    },
  };
}
function chartColors() {
  const cs = getComputedStyle(document.documentElement);
  return {
    accent: cs.getPropertyValue('--accent').trim() || '#e5484d',
    neutral: cs.getPropertyValue('--muted').trim() || '#85858b',
  };
}
function cleanup() { charts.forEach(c => { try { c.destroy(); } catch {} }); charts.length = 0; }

export async function render(main) {
  registerCleanup(cleanup);
  main.innerHTML = `
    <div class="seg" id="p-seg">
      <button data-m="exercise" class="${mode === 'exercise' ? 'active' : ''}">Упражнение</button>
      <button data-m="weight" class="${mode === 'weight' ? 'active' : ''}">Вес тела</button>
      <button data-m="steps" class="${mode === 'steps' ? 'active' : ''}">Шаги</button>
    </div>
    <div id="p-body"></div>
  `;
  $('#p-seg', main).addEventListener('click', e => {
    const b = e.target.closest('[data-m]'); if (!b) return;
    mode = b.dataset.m;
    $$('#p-seg button', main).forEach(x => x.classList.toggle('active', x === b));
    drawBody(main);
  });
  await drawBody(main);
}

async function drawBody(main) {
  cleanup();
  const body = $('#p-body', main);
  body.innerHTML = '';
  if (mode === 'exercise') await drawExercise(body, main);
  if (mode === 'weight') await drawWeight(body);
  if (mode === 'steps') await drawSteps(body);
}

// ---------- Упражнение ----------
async function drawExercise(body, main) {
  if (!exerciseId) {
    const last = (await db.sets.orderBy('date').reverse().first());
    exerciseId = last?.exerciseId ?? null;
  }
  const ex = exerciseId ? await db.exercises.get(exerciseId) : null;
  body.innerHTML = `
    <button class="btn ghost" id="p-pick" style="width:100%;margin-bottom:12px">${ex ? esc(ex.name) : 'Выбрать упражнение'} · сменить</button>
    <div id="p-ex-body"></div>
  `;
  $('#p-pick', body).addEventListener('click', () => pickEx(main));
  if (!ex) { $('#p-ex-body', body).innerHTML = `<div class="card empty">${icon('dumbbell', 26)}<div style="margin-top:8px">Нет данных — запишите первую тренировку</div></div>`; return; }

  const sets = (await db.sets.where('exerciseId').equals(exerciseId).toArray())
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt - b.createdAt));
  const sessions = [];
  for (const s of sets) {
    let ses = sessions.find(x => x.date === s.date);
    if (!ses) { ses = { date: s.date, sets: [] }; sessions.push(ses); }
    ses.sets.push(s);
  }
  for (const ses of sessions) {
    ses.topW = Math.max(...ses.sets.map(x => x.weightKg));
    ses.cwMin = Math.min(...ses.sets.map(x => x.weightKg));
    ses.maxR = Math.max(...ses.sets.map(x => x.reps));
    ses.bestE = Math.max(...ses.sets.map(x => e1rm(x.weightKg, x.reps)));
    ses.vol = ses.sets.reduce((a, x) => a + x.weightKg * x.reps, 0);
  }
  const exBody = $('#p-ex-body', body);
  if (!sessions.length) {
    exBody.innerHTML = `<div class="card empty">${icon('dumbbell', 26)}<div style="margin-top:8px">По этому упражнению пока нет подходов</div></div>`;
    return;
  }
  const labels = sessions.map(x => ruDate(x.date));
  const cfg = chartBase();
  const cw = !!ex.counterweight; // тренажёр с противовесом: меньше вес = тяжелее
  exBody.innerHTML = `
    <div class="card">
      <div class="stat-grid" style="margin-bottom:10px">
        ${cw
          ? `<div class="stat"><div class="s-val">${fmtNum(Math.min(...sessions.map(x => x.cwMin)))}</div><div class="s-name">мин. противовес, кг</div></div>
             <div class="stat"><div class="s-val">${Math.max(...sessions.map(x => x.maxR))}</div><div class="s-name">макс. повторы</div></div>
             <div class="stat"><div class="s-val">${sets.length}</div><div class="s-name">подходов всего</div></div>`
          : `<div class="stat"><div class="s-val">${fmtNum(Math.max(...sessions.map(x => x.topW)))}</div><div class="s-name">макс. вес, кг</div></div>
             <div class="stat"><div class="s-val">${fmtNum(Math.max(...sessions.map(x => x.bestE)))}</div><div class="s-name">лучший e1RM</div></div>
             <div class="stat"><div class="s-val">${fmtNum(Math.round(Math.max(...sessions.map(x => x.vol))), 0)}</div><div class="s-name">макс. объём сессии, кг</div></div>`}
        <div class="stat"><div class="s-val">${sessions.length}</div><div class="s-name">тренировок</div></div>
      </div>
      <div class="chart-box"><canvas id="c-ex"></canvas></div>
      <div class="small muted mt" style="text-align:center">${cw
        ? 'Противовес: рост силы — это снижение веса на стеке (график вниз = прогресс)'
        : 'e1RM = вес × (1 + повторы/30) — оценка максимума на 1 повтор'}</div>
    </div>
    <div class="card">
      <div class="card-title"><h3>История по тренировкам</h3></div>
      <div class="table-wrap"><table class="hist">
        ${cw
          ? `<tr><th>Дата</th><th>Подходов</th><th>Мин. противовес</th><th>Макс. повторы</th><th>Δ мин.</th></tr>`
          : `<tr><th>Дата</th><th>Подходов</th><th>Топ вес</th><th>e1RM</th><th>Объём</th><th>Δ топа</th></tr>`}
        ${[...sessions].reverse().map((x, i, arr) => {
          const prev = arr[i + 1];
          if (cw) {
            const d = prev ? round1(x.cwMin - prev.cwMin) : null;
            return `<tr>
              <td>${ruDate(x.date)}</td>
              <td>${x.sets.length}</td>
              <td>${fmtNum(x.cwMin)}</td>
              <td>${x.maxR}</td>
              <td class="${d == null ? '' : d < 0 ? 'pos' : d > 0 ? 'neg' : ''}">${d == null ? '—' : (d > 0 ? '+' : '') + fmtNum(d)}</td>
            </tr>`;
          }
          const d = prev ? round1(x.topW - prev.topW) : null;
          return `<tr>
            <td>${ruDate(x.date)}</td>
            <td>${x.sets.length}</td>
            <td>${fmtNum(x.topW)}</td>
            <td>${fmtNum(x.bestE)}</td>
            <td>${fmtNum(Math.round(x.vol), 0)}</td>
            <td class="${d == null ? '' : d > 0 ? 'pos' : d < 0 ? 'neg' : ''}">${d == null ? '—' : (d > 0 ? '+' : '') + fmtNum(d)}</td>
          </tr>`;
        }).join('')}
      </table></div>
    </div>
  `;
  const cc = chartColors();
  charts.push(new Chart($('#c-ex', exBody), {
    type: 'line',
    data: {
      labels,
      datasets: cw
        ? [{ label: 'Мин. противовес, кг', data: sessions.map(x => x.cwMin), borderColor: cc.accent, backgroundColor: 'rgba(229,72,77,.10)', fill: true, tension: .32, borderWidth: 2, pointRadius: 3 }]
        : [
            { label: 'Топ вес, кг', data: sessions.map(x => x.topW), borderColor: cc.accent, backgroundColor: 'rgba(229,72,77,.10)', fill: true, tension: .32, borderWidth: 2, pointRadius: 3 },
            { label: 'e1RM', data: sessions.map(x => round1(x.bestE)), borderColor: cc.neutral, borderDash: [6, 4], tension: .32, borderWidth: 1.5, pointRadius: 2 },
          ],
    },
    options: cfg,
  }));
}

function pickEx(main) {
  const host = el(`<div>
    <input type="text" id="pq" placeholder="Поиск…" style="width:100%;margin-bottom:10px">
    <div id="pl"></div>
  </div>`);
  const sheet = openSheet('Упражнение для прогресса', host);
  const draw = async q => {
    const all = (await db.sets.toArray());
    const cnt = new Map();
    for (const s of all) cnt.set(s.exerciseId, (cnt.get(s.exerciseId) || 0) + 1);
    const ids = [...new Set(all.map(s => s.exerciseId))];
    const exs = (await db.exercises.bulkGet(ids)).filter(Boolean)
      .filter(e => !q || e.name.toLowerCase().includes(q.toLowerCase()) || (e.aliases || '').toLowerCase().includes(q.toLowerCase()))
      .sort((a, b) => (cnt.get(b.id) || 0) - (cnt.get(a.id) || 0));
    host.querySelector('#pl').innerHTML = exs.map(e => `
      <button class="list-item" data-id="${e.id}" style="width:100%;text-align:left;cursor:pointer">
        <div class="avatar-ico">${icon('dumbbell')}</div>
        <div class="grow"><div class="title">${esc(e.name)}</div><div class="sub">${e.muscleGroup} · ${cnt.get(e.id)} подходов</div></div>
        <span class="muted">›</span>
      </button>`).join('') || '<div class="empty">Не найдено</div>';
  };
  draw('');
  host.querySelector('#pq').addEventListener('input', e => draw(e.target.value));
  host.querySelector('#pl').addEventListener('click', e => {
    const id = e.target.closest('[data-id]')?.dataset.id;
    if (!id) return;
    exerciseId = +id;
    sheet.close();
    drawBody(main);
  });
}

// ---------- Вес тела ----------
async function drawWeight(body) {
  const rows = (await db.dayLogs.toArray()).filter(r => r.bodyWeight != null).sort((a, b) => (a.date < b.date ? -1 : 1));
  const card = el(`<div class="card">
    ${rows.length ? `
      <div class="stat-grid" style="margin-bottom:10px">
        <div class="stat"><div class="s-val">${fmtNum(rows.at(-1).bodyWeight)}</div><div class="s-name">последний вес, кг</div></div>
        <div class="stat"><div class="s-val">${rows.length > 1 ? (rows.at(-1).bodyWeight - rows[0].bodyWeight > 0 ? '+' : '') + fmtNum(round1(rows.at(-1).bodyWeight - rows[0].bodyWeight)) : '—'}</div><div class="s-name">изменение за период</div></div>
        <div class="stat"><div class="s-val">${fmtNum(Math.min(...rows.map(r => r.bodyWeight)))}</div><div class="s-name">минимум, кг</div></div>
        <div class="stat"><div class="s-val">${fmtNum(Math.max(...rows.map(r => r.bodyWeight)))}</div><div class="s-name">максимум, кг</div></div>
      </div>
      <div class="chart-box tall"><canvas id="c-w"></canvas></div>
      <div class="small muted mt" style="text-align:center">Пунктир — скользящее среднее за 7 записей</div>`
      : `<div class="empty">${icon('scale', 24)}<div style="margin-top:8px">Записывайте вес в «Дневнике дня» — график появится здесь</div></div>`}
  </div>`);
  body.appendChild(card);
  if (rows.length) {
    // скользящее среднее
    const ma = rows.map((_, i) => {
      const from = Math.max(0, i - 6);
      const win = rows.slice(from, i + 1);
      return round1(win.reduce((a, r) => a + r.bodyWeight, 0) / win.length);
    });
    const min = Math.min(...rows.map(r => r.bodyWeight)), max = Math.max(...rows.map(r => r.bodyWeight));
    const cfg = chartBase();
    cfg.scales.y.min = Math.floor((min - 2) * 2) / 2;
    cfg.scales.y.max = Math.ceil((max + 2) * 2) / 2;
    const cc = chartColors();
    charts.push(new Chart($('#c-w', card), {
      type: 'line',
      data: {
        labels: rows.map(r => ruDate(r.date)),
        datasets: [
          { label: 'Вес, кг', data: rows.map(r => r.bodyWeight), borderColor: cc.accent, backgroundColor: 'rgba(229,72,77,.10)', fill: true, tension: .3, borderWidth: 2, pointRadius: 3 },
          { label: 'Среднее 7', data: ma, borderColor: cc.neutral, borderDash: [6, 4], tension: .3, borderWidth: 1.5, pointRadius: 0 },
        ],
      },
      options: cfg,
    }));
  }
}

// ---------- Шаги ----------
async function drawSteps(body) {
  const rows = await db.dayLogs.toArray();
  const goal = await goalFor(todayStr());
  const s = await getSettings();
  const byDate = new Map(rows.map(r => [r.date, r.steps ?? 0]));
  const today = todayStr();
  const weeks = [];
  for (let i = 11; i >= 0; i--) {
    const w = weekDates(addDaysStr(today, -7 * i), s.weekStart);
    const days = w.map(d => byDate.get(d) || 0);
    const avg = Math.round(days.reduce((a, b) => a + b, 0) / 7);
    weeks.push({ label: ruDate(w[0]), avg, total: days.reduce((a, b) => a + b, 0) });
  }
  const last7 = weekDates(today, s.weekStart).map(d => byDate.get(d) || 0);
  body.innerHTML = `
    <div class="card">
      <div class="stat-grid" style="margin-bottom:10px">
        <div class="stat"><div class="s-val">${fmtNum(Math.round(last7.reduce((a, b) => a + b, 0) / 7), 0)}</div><div class="s-name">в среднем за неделю</div></div>
        <div class="stat"><div class="s-val">${fmtNum(last7.reduce((a, b) => a + b, 0), 0)}</div><div class="s-name">всего за неделю</div></div>
        <div class="stat"><div class="s-val">${fmtNum(Math.max(0, ...byDate.values()), 0)}</div><div class="s-name">рекорд за день</div></div>
        <div class="stat"><div class="s-val">${rows.filter(r => r.steps).length}</div><div class="s-name">дней с записями</div></div>
      </div>
      <div class="chart-box"><canvas id="c-s"></canvas></div>
      <div class="small muted mt" style="text-align:center">Средние по неделям (последние 12) · пунктир — цель</div>
    </div>
  `;
  const cfg = chartBase();
  cfg.scales.y.beginAtZero = true;
  const goalLine = {
    id: 'goalLine',
    afterDatasetsDraw(chart, args, opts) {
      if (!opts?.value || !chart.scales.y) return;
      const { ctx, chartArea: { left, right }, scales: { y } } = chart;
      if (opts.value < y.min || opts.value > y.max * 1.05) {
        chart.options.scales.y.max = Math.ceil(opts.value * 1.15 / 1000) * 1000;
        return;
      }
      const py = y.getPixelForValue(opts.value);
      const cc = chartColors();
      ctx.save();
      ctx.strokeStyle = cc.accent;
      ctx.globalAlpha = .6;
      ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.moveTo(left, py); ctx.lineTo(right, py); ctx.stroke();
      ctx.globalAlpha = .9;
      ctx.fillStyle = cc.accent;
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.fillText('цель ' + opts.value.toLocaleString('ru-RU'), left + 4, py - 4);
      ctx.restore();
    },
  };
  charts.push(new Chart($('#c-s', body), {
    type: 'bar',
    data: {
      labels: weeks.map(w => w.label),
      datasets: [{ label: 'Шаги в день (среднее за неделю)', data: weeks.map(w => w.avg), backgroundColor: '#85858bcc', hoverBackgroundColor: chartColors().accent, borderRadius: 4, maxBarThickness: 32 }],
    },
    options: { ...cfg, plugins: { ...cfg.plugins, goalLine: { value: goal.steps } } },
    plugins: [goalLine],
  }));
}
