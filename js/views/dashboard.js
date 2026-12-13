// ============ Дашборд «Сегодня» ============
import { db, goalFor, foodTotals, getSettings, saveSettings } from '../db.js';
import { el, $, $$, todayStr, addDaysStr, weekDates, WD_SHORT, fmtNum, fmtInt, ringSVG, ruDate } from '../util.js';
import { icon } from '../icons.js';

export async function render(main) {
  const today = todayStr();
  const s = await getSettings();
  const goal = await goalFor(today);
  const [entries, log, weights, weekWorkouts, weekFood] = await Promise.all([
    db.foodEntries.where('date').equals(today).toArray(),
    db.dayLogs.get(today),
    db.dayLogs.orderBy('date').reverse().limit(60).toArray(),
    db.workouts.where('date').between(weekDates(today, s.weekStart)[0], addDaysStr(weekDates(today, s.weekStart)[6], 1)).toArray(),
    db.foodEntries.where('date').between(weekDates(today, s.weekStart)[0], addDaysStr(weekDates(today, s.weekStart)[6], 1)).toArray(),
  ]);
  const tot = foodTotals(entries);
  const wRows = weights.filter(r => r.bodyWeight).sort((a, b) => a.date < b.date ? 1 : -1);
  const lastW = wRows[0]?.bodyWeight ?? null;
  const prevW = wRows[1]?.bodyWeight ?? null;
  const dW = lastW != null && prevW != null ? lastW - prevW : null;

  const week = weekDates(today, s.weekStart);
  const gymDays = new Set(weekWorkouts.map(w => w.date));
  const foodDays = new Set(weekFood.map(e => e.date));
  const streak = await calcStreak(today);

  const kcalPct = goal.kcal ? tot.kcal / goal.kcal : 0;
  const macros = [
    { name: 'Белки', val: tot.protein, goal: goal.protein, color: 'var(--protein)' },
    { name: 'Жиры', val: tot.fat, goal: goal.fat, color: 'var(--fat)' },
    { name: 'Углеводы', val: tot.carbs, goal: goal.carbs, color: 'var(--carbs)' },
  ];
  const steps = log?.steps ?? null;
  const stepsPct = goal.steps && steps ? Math.min(1.5, steps / goal.steps) : 0;

  main.innerHTML = `
    ${!s.onboarded && !entries.length && steps == null && !lastW ? `
    <div class="card" id="onboarding">
      <div class="card-title"><h3>Как пользоваться</h3></div>
      <div class="hint" style="font-size:13px;line-height:1.6;color:var(--text2)">
        1. Каждый день записывайте <b>вес и шаги</b> — кнопка ниже<br>
        2. Еду считайте в Yazio (или как удобно) и вписывайте <b>готовые КБЖУ</b> во вкладке «Еда»<br>
        3. В зале открывайте вкладку <b>«Зал»</b> — подходи и повторения вводятся парой касаний, веса подтянутся сами
      </div>
      <button class="btn primary mt" id="ob-ok" style="width:100%">Понятно</button>
    </div>` : ''}
    <div class="quick-row">
      <button class="quick" data-go="food"><span class="q-ico">${icon('food', 22)}</span>Еда</button>
      <button class="quick" data-go="workout"><span class="q-ico">${icon('dumbbell', 22)}</span>Тренировка</button>
      <button class="quick" data-go="day"><span class="q-ico">${icon('scale', 22)}</span>Вес и шаги</button>
    </div>

    <div class="card">
      <div class="card-title"><h3>КБЖУ · ${ruDate(today)}</h3><a class="val" href="#/food" style="color:var(--accent)">Подробнее</a></div>
      <div class="ring-wrap">
        ${ringSVG(kcalPct, 116, 10)}
        <div style="flex:1;min-width:0">
          <div class="ring" style="position:static;width:auto;height:auto;display:none"></div>
          <div style="display:flex;align-items:baseline;gap:8px">
            <span class="big-num">${fmtInt(tot.kcal)}</span><span class="muted small">/ ${fmtInt(goal.kcal)} ккал</span>
          </div>
          <div class="small muted">${kcalPct > 1 ? 'превышение на ' + Math.round((kcalPct - 1) * 100) + '%' : 'осталось ' + fmtInt(Math.max(0, goal.kcal - tot.kcal)) + ' ккал'}</div>
          ${macros.map(m => `
            <div class="mbar">
              <div class="mbar-top"><span><span class="plate-dot" style="background:${m.color}"></span>${m.name} <b>${fmtNum(m.val)}</b> / ${fmtNum(m.goal)} г</span><span class="mono">${m.goal ? Math.round(m.val / m.goal * 100) : 0}%</span></div>
              <div class="track"><i style="transform:scaleX(${Math.min(1, m.goal ? m.val / m.goal : 0)});background:${m.color}" class="${m.val > m.goal ? 'over' : ''}"></i></div>
            </div>`).join('')}
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-title"><h3>Шаги</h3><span class="val mono">${fmtInt(steps ?? 0)} / ${fmtInt(goal.steps)}</span></div>
      <div class="track" style="height:8px"><i style="transform:scaleX(${Math.min(1, stepsPct)});background:${stepsPct >= 1 ? 'var(--ok)' : 'var(--text2)'}"></i></div>
      <div class="small muted mt">${steps == null ? 'Не записано сегодня — нажмите «Вес и шаги»' : stepsPct >= 1 ? 'Цель выполнена' + (stepsPct > 1.15 ? '· перебор на ' + fmtInt(steps - goal.steps) + ' ш.' : '') : 'Осталось ' + fmtInt(goal.steps - steps) + ' шагов (' + Math.round(stepsPct * 100) + '%)'}</div>
    </div>

    <div class="stat-grid">
      <div class="card" style="margin:0" data-go="day">
        <div class="card-title" style="margin-bottom:4px"><h3>Вес тела</h3></div>
        <div class="big-num">${lastW != null ? fmtNum(lastW) : '—'} <span class="muted" style="font-size:12px">кг</span></div>
        <div class="small ${dW == null ? 'muted' : dW <= 0 ? 'delta-up' : 'delta-down'}">${dW == null ? 'записей пока нет' : (dW > 0 ? '+' : '−') + fmtNum(Math.abs(dW)) + ' кг к прошлому'}</div>
      </div>
      <div class="card" style="margin:0">
        <div class="card-title" style="margin-bottom:4px"><h3>Серия</h3></div>
        <div class="big-num">${streak}</div>
        <div class="small muted">дней подряд с записями</div>
      </div>
    </div>

    <div class="card mt">
      <div class="card-title"><h3>Неделя</h3><a class="val small" href="#/progress" style="color:var(--accent)">Прогресс</a></div>
      <div class="week">
        ${week.map((d, i) => {
          const gym = gymDays.has(d), food = foodDays.has(d);
          return `<div class="wd ${d === today ? 'today' : ''}">
            <span class="wd-name">${WD_SHORT[i]}</span>
            <span class="wd-dot ${gym ? 'on-gym' : ''} ${food ? 'on-food' : ''}"><span class="d"></span></span>
          </div>`;
        }).join('')}
      </div>
      <div class="small muted mt"><span class="plate-dot" style="background:var(--accent)"></span>тренировка · <span class="plate-dot" style="background:var(--text2)"></span>записана еда</div>
    </div>
  `;

  main.addEventListener('click', async e => {
    if (e.target.closest('#ob-ok')) {
      await saveSettings({ onboarded: true });
      $('#onboarding', main)?.remove();
      return;
    }
    const go = e.target.closest('[data-go]')?.dataset.go;
    if (go === 'food') location.hash = '#/food';
    if (go === 'workout') location.hash = '#/workout';
    if (go === 'day') location.hash = '#/more/day';
  }, { once: true });
}

async function calcStreak(today) {
  const DAYS = 90;
  const from = addDaysStr(today, -DAYS);
  const [fe, dl, ws, ss] = await Promise.all([
    db.foodEntries.where('date').aboveOrEqual(from).toArray(),
    db.dayLogs.where('date').aboveOrEqual(from).toArray(),
    db.workouts.where('date').aboveOrEqual(from).toArray(),
    db.sets.where('date').aboveOrEqual(from).toArray(),
  ]);
  const daysWithData = new Set([
    ...fe.map(e => e.date),
    ...dl.filter(r => r.bodyWeight != null || r.steps != null).map(r => r.date),
    ...ws.filter(w => ss.some(s => s.workoutId === w.id)).map(w => w.date),
  ]);
  let streak = 0, d = today;
  if (!daysWithData.has(d)) d = addDaysStr(d, -1); // сегодня ещё может быть впереди
  while (daysWithData.has(d)) { streak++; d = addDaysStr(d, -1); }
  return streak;
}
