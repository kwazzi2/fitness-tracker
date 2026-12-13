// ============ Питание: ручной ввод КБЖУ (Yazio → сюда), приёмы, копирование дня ============
import { db, goalFor, foodTotals, MEALS } from '../db.js';
import { el, $, $$, esc, toast, openSheet, confirmDialog, todayStr, addDaysStr, ruFull, ruDate, fmtNum, fmtInt, ringSVG } from '../util.js';
import { icon } from '../icons.js';

let curDate = todayStr();

export async function render(main) {
  main.innerHTML = `
    <div class="date-nav">
      <button class="icon-btn" data-a="prev">${icon('chevron-left', 20)}</button>
      <div class="date-label" data-a="pick">${icon('calendar', 16)}<span id="dlabel"></span></div>
      <button class="icon-btn" data-a="next">${icon('chevron-right', 20)}</button>
      <button class="icon-btn" data-a="today" title="Сегодня">${icon('today', 18)}</button>
    </div>
    <div id="n-body"></div>
  `;
  const nav = $('.date-nav', main);
  nav.addEventListener('click', e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'prev') { curDate = addDaysStr(curDate, -1); draw(main); }
    if (a === 'next') { curDate = addDaysStr(curDate, 1); draw(main); }
    if (a === 'today') { curDate = todayStr(); draw(main); }
    if (a === 'pick') {
      const inp = el(`<input type="date" value="${curDate}" style="position:absolute;opacity:0">`);
      nav.appendChild(inp); inp.showPicker?.(); inp.click?.();
      inp.addEventListener('change', () => { if (inp.value) { curDate = inp.value; draw(main); } inp.remove(); });
    }
  });
  await draw(main);
}

async function draw(main) {
  const goal = await goalFor(curDate);
  const entries = (await db.foodEntries.where('date').equals(curDate).toArray())
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  const tot = foodTotals(entries);
  const kcalPct = goal.kcal ? tot.kcal / goal.kcal : 0;
  const recent = await recentEntries();

  $('#dlabel', main).textContent = ruFull(curDate);
  const body = $('#n-body', main);
  body.innerHTML = `
    <div class="card">
      <div class="ring-wrap">
        ${ringSVG(kcalPct, 100, 10)}
        <div style="flex:1">
          <div style="display:flex;align-items:baseline;gap:8px"><span class="big-num">${fmtInt(tot.kcal)}</span><span class="muted small">/ ${fmtInt(goal.kcal)} ккал</span></div>
          ${[['Белки', tot.protein, goal.protein, 'var(--protein)'], ['Жиры', tot.fat, goal.fat, 'var(--fat)'], ['Углеводы', tot.carbs, goal.carbs, 'var(--carbs)']].map(([n, v, g, c]) => `
            <div class="mbar"><div class="mbar-top"><span><span class="plate-dot" style="background:${c}"></span>${n} <b>${fmtNum(v)}</b> / ${fmtNum(g)} г</span><span class="mono">${g ? Math.round(v / g * 100) : 0}%</span></div>
            <div class="track"><i style="transform:scaleX(${Math.min(1, g ? v / g : 0)});background:${c}" class="${v > g ? 'over' : ''}"></i></div></div>`).join('')}
        </div>
      </div>
    </div>

    <div class="btn-row" style="margin-bottom:12px">
      <button class="btn primary" data-a="add">${icon('plus', 16)} Добавить</button>
      <button class="btn ghost" data-a="copy-y" title="Скопировать вчерашние записи">${icon('copy', 16)} Вчера</button>
      ${entries.length ? `<button class="btn ghost" data-a="clear" title="Удалить все записи дня">${icon('trash', 16)}</button>` : ''}
    </div>

    ${recent.length && !entries.length ? `
      <div class="small muted" style="margin:4px 0 8px">Недавние — повторить одним касанием</div>
      <div class="chip-row" style="margin-bottom:12px" id="recent-chips">
        ${recent.map((r, i) => `<button class="chip" data-rec="${i}">${esc(r.name)} · ${fmtInt(r.kcal)}</button>`).join('')}
      </div>` : ''}

    ${MEALS.map(meal => {
      const list = entries.filter(e => e.meal === meal.key);
      const mt = foodTotals(list);
      return `
        <div class="meal-head">${meal.name} <span class="meal-sum mono">${fmtInt(mt.kcal)} ккал</span></div>
        ${list.map(e => `
          <div class="food-entry" data-edit="${e.id}">
            <div class="grow">
              <div class="f-name">${esc(e.name)}</div>
              <div class="f-sub">${e.grams ? fmtNum(e.grams, 0) + ' г · ' : ''}Б ${fmtNum(e.protein)} · Ж ${fmtNum(e.fat)} · У ${fmtNum(e.carbs)}</div>
            </div>
            <div class="f-kcal">${fmtInt(e.kcal)}</div>
            <button class="icon-btn" data-del="${e.id}" style="width:32px;height:32px">${icon('trash', 15)}</button>
          </div>`).join('') || `<div class="small muted" style="padding:2px 4px 10px">—</div>`}
      `;
    }).join('')}
  `;

  body.addEventListener('click', async e => {
    const del = e.target.closest('[data-del]')?.dataset.del;
    if (del) {
      e.stopPropagation();
      await db.foodEntries.delete(+del);
      draw(main);
      return;
    }
    const rec = e.target.closest('[data-rec]')?.dataset.rec;
    if (rec) {
      const r = recent[+rec];
      await db.foodEntries.add({ date: curDate, meal: defaultMeal(), ...r, createdAt: Date.now() + Math.random() });
      toast('Добавлено: ' + r.name, 'ok');
      draw(main);
      return;
    }
    const edit = e.target.closest('[data-edit]')?.dataset.edit;
    if (edit) { editEntry(+edit, main); return; }
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'add') manualSheet(main, null);
    if (a === 'copy-y') {
      const y = addDaysStr(curDate, -1);
      const ys = await db.foodEntries.where('date').equals(y).toArray();
      if (!ys.length) { toast('Вчера записей нет', 'warn'); return; }
      for (const e2 of ys) await db.foodEntries.add({ ...e2, id: undefined, date: curDate, createdAt: Date.now() + Math.random() });
      toast(`Скопировано позиций: ${ys.length}`, 'ok');
      draw(main);
    }
    if (a === 'clear') {
      if (!(await confirmDialog(`Удалить все записи еды за ${ruFull(curDate).toLowerCase()}?`, 'Удалить'))) return;
      await db.foodEntries.where('date').equals(curDate).delete();
      toast('День очищен');
      draw(main);
    }
  }, { once: true });
}

function defaultMeal() {
  if (curDate !== todayStr()) return 'lunch';
  const h = new Date().getHours();
  if (h < 11) return 'breakfast';
  if (h < 16) return 'lunch';
  if (h < 22) return 'dinner';
  return 'snack';
}

// последние разные блюда — быстрый повтор одним касанием
async function recentEntries() {
  const all = (await db.foodEntries.orderBy('createdAt').reverse().limit(200).toArray())
    .filter(e => e.name && (e.kcal > 0 || e.protein || e.fat || e.carbs));
  const seen = new Set();
  const out = [];
  for (const e of all) {
    if (seen.has(e.name)) continue;
    seen.add(e.name);
    out.push({ name: e.name, grams: e.grams ?? null, kcal: e.kcal || 0, protein: e.protein || 0, fat: e.fat || 0, carbs: e.carbs || 0 });
    if (out.length >= 6) break;
  }
  return out;
}

// ---------- Ручной ввод КБЖУ (например, из Yazio) ----------
function manualSheet(main, existing) {
  const v = existing || { name: '', grams: '', kcal: '', protein: '', fat: '', carbs: '' };
  const host = el(`<div>
    <div class="field"><label>Что съели</label><input type="text" id="m-name" value="${esc(v.name)}" placeholder="Напр. Обед из Yazio"></div>
    <div class="grid-2">
      <div class="field"><label>Ккал</label><input type="number" id="m-k" value="${v.kcal}" placeholder="0" inputmode="decimal"></div>
      <div class="field"><label>Граммы (необяз.)</label><input type="number" id="m-g" value="${v.grams ?? ''}" placeholder="—" inputmode="decimal"></div>
    </div>
    <div class="grid-3">
      <div class="field"><label>Белки</label><input type="number" id="m-p" value="${v.protein}" step="0.5" placeholder="0" inputmode="decimal"></div>
      <div class="field"><label>Жиры</label><input type="number" id="m-f" value="${v.fat}" step="0.5" placeholder="0" inputmode="decimal"></div>
      <div class="field"><label>Углеводы</label><input type="number" id="m-c" value="${v.carbs}" step="0.5" placeholder="0" inputmode="decimal"></div>
    </div>
    <div class="field"><label>Приём пищи</label>
      <select id="m-meal">${MEALS.map(m => `<option value="${m.key}">${m.name}</option>`).join('')}</select>
    </div>
    <button class="btn primary lg" id="add" style="width:100%">${existing ? 'Сохранить' : 'Добавить'}</button>
  </div>`);
  const sheet = openSheet(existing ? 'Изменить запись' : 'Добавить еду · ' + ruFull(curDate), host);
  host.querySelector('#m-meal').value = existing?.meal || defaultMeal();
  host.querySelector('#add').addEventListener('click', async () => {
    const name = host.querySelector('#m-name').value.trim();
    const kcal = +host.querySelector('#m-k').value || 0;
    const anyMacros = +host.querySelector('#m-p').value || +host.querySelector('#m-f').value || +host.querySelector('#m-c').value;
    if (!name) { toast('Укажите название', 'warn'); return; }
    if (!kcal && !anyMacros) { toast('Впишите КБЖУ — например, из Yazio', 'warn'); return; }
    const val = {
      name, grams: +host.querySelector('#m-g').value || null, kcal,
      protein: +host.querySelector('#m-p').value || 0,
      fat: +host.querySelector('#m-f').value || 0,
      carbs: +host.querySelector('#m-c').value || 0,
    };
    if (existing) {
      await db.foodEntries.update(existing.id, { ...val, meal: host.querySelector('#m-meal').value });
      toast('Сохранено', 'ok');
    } else {
      await db.foodEntries.add({ date: curDate, meal: host.querySelector('#m-meal').value, createdAt: Date.now() + Math.random(), ...val });
      toast('Добавлено', 'ok');
    }
    sheet.close();
    draw(main);
  });
}

// правка записи
async function editEntry(id, main) {
  const e = await db.foodEntries.get(id);
  manualSheet(main, e);
}
