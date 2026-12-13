// ============ История тренировок ============
import { db, e1rm } from '../db.js';
import { el, $, $$, ruFull, fmtNum, confirmDialog, toast } from '../util.js';
import { icon } from '../icons.js';

export async function render(main) {
  const workouts = (await db.workouts.toArray()).sort((a, b) => (a.date < b.date ? 1 : -1));
  const allSets = await db.sets.toArray();
  const exMap = new Map((await db.exercises.toArray()).map(e => [e.id, e]));

  const rows = [];
  for (const w of workouts) {
    const sets = allSets.filter(s => s.workoutId === w.id);
    if (!sets.length) continue;
    const vol = sets.reduce((a, s) => a + s.weightKg * s.reps, 0);
    const exIds = [...new Set(sets.map(s => s.exerciseId))];
    rows.push({ w, sets, vol, exIds });
  }

  main.innerHTML = `
    <div class="card">
      <div class="card-title"><h3>Всего тренировок</h3><span class="val">${rows.length}</span></div>
      <div class="stat-grid">
        <div class="stat"><div class="s-val">${fmtNum(Math.round(rows.reduce((a, r) => a + r.vol, 0)), 0)}</div><div class="s-name">объём за всё время, кг</div></div>
        <div class="stat"><div class="s-val">${rows.reduce((a, r) => a + r.sets.length, 0)}</div><div class="s-name">подходов всего</div></div>
      </div>
    </div>
    <div id="list">
      ${rows.length ? '' : `<div class="card empty">${icon('book', 26)}<div style="margin-top:8px">Тренировок пока нет</div></div>`}
    </div>
  `;
  const list = $('#list', main);
  rows.forEach(r => {
    const names = r.exIds.map(id => exMap.get(id)?.name || '?').slice(0, 3).join(', ') + (r.exIds.length > 3 ? ` +${r.exIds.length - 3}` : '');
    const item = el(`<a class="list-item" href="#/workout?date=${r.w.date}" style="cursor:pointer">
      <div class="avatar-ico">${icon('dumbbell')}</div>
      <div class="grow">
        <div class="title">${ruFull(r.w.date)} <span class="muted" style="font-weight:600">· ${r.sets.length} подходов</span></div>
        <div class="sub">${names}</div>
      </div>
      <div style="text-align:right">
        <div class="num" style="font-weight:800">${fmtNum(Math.round(r.vol), 0)} кг</div>
        <button class="icon-btn" data-del="${r.w.id}" style="width:30px;height:30px">${icon('trash', 15)}</button>
      </div>
    </a>`);
    item.querySelector('[data-del]').addEventListener('click', async e => {
      e.preventDefault(); e.stopPropagation();
      if (!(await confirmDialog(`Удалить тренировку от ${ruFull(r.w.date)} со всеми подходами?`))) return;
      await db.sets.where('workoutId').equals(r.w.id).delete();
      await db.workouts.delete(r.w.id);
      toast('Тренировка удалена');
      render(main);
    });
    list.appendChild(item);
  });
}
