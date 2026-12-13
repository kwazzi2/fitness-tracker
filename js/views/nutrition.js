// ============ Питание: записи по дням, каталог на 100 г, избранное, копирование дня ============
import { db, goalFor, foodTotals, MEALS } from '../db.js';
import { el, $, $$, esc, toast, openSheet, confirmDialog, todayStr, addDaysStr, ruFull, ruDate, fmtNum, fmtInt, ringSVG, stepperHTML, bindStepper, round1 } from '../util.js';
import { icon } from '../icons.js';

let curDate = todayStr();

export async function render(main) {
  main.innerHTML = `
    <div class="date-nav">
      <button class="icon-btn" data-a="prev">‹</button>
      <div class="date-label" data-a="pick"><span id="dlabel"></span></div>
      <button class="icon-btn" data-a="next">›</button>
      <button class="icon-btn" data-a="today" title="Сегодня">●</button>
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
  const favorites = (await db.foodProducts.where('isFavorite').equals(1).toArray());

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
      <button class="btn primary" data-a="add">${icon('plus', 16)} Добавить еду</button>
      <button class="btn ghost" data-a="copy-y">${icon('copy', 16)} Копировать вчера</button>
    </div>

    ${MEALS.map(meal => {
      const list = entries.filter(e => e.meal === meal.key);
      const mt = foodTotals(list);
      return `
        <div class="meal-head">${meal.name} <span class="meal-sum num">${fmtInt(mt.kcal)} ккал</span></div>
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
    const edit = e.target.closest('[data-edit]')?.dataset.edit;
    if (edit) { editEntry(+edit, main); return; }
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'add') addSheet(main);
    if (a === 'copy-y') {
      const y = addDaysStr(curDate, -1);
      const ys = await db.foodEntries.where('date').equals(y).toArray();
      if (!ys.length) { toast('Вчера записей нет', 'warn'); return; }
      for (const e2 of ys) await db.foodEntries.add({ ...e2, id: undefined, date: curDate, createdAt: Date.now() + Math.random() });
      toast(`Скопировано позиций: ${ys.length}`, 'ok');
      draw(main);
    }
  }, { once: true });
}

// ---------- Добавление: избранное / каталог / вручную ----------
function addSheet(main) {
  const host = el(`<div>
    <div class="chip-row" style="margin-bottom:10px"></div>
    <div id="fav"></div>
    <input type="text" id="pq" placeholder="Поиск по каталогу" style="width:100%;margin-bottom:12px">
    <div id="pl"></div>
    <div class="divider"></div>
    <button class="btn ghost" id="manual" style="width:100%">${icon('pencil', 16)} Ввести вручную (готовые КБЖУ)</button>
  </div>`);
  const sheet = openSheet('Добавить еду · ' + ruFull(curDate), host);

  const favRow = host.querySelector('.chip-row');
  const mealSel = el(`<select id="meal"><option value="" disabled selected>Приём пищи…</option>${MEALS.map(m => `<option value="${m.key}">${m.name}</option>`).join('')}</select>`);
  mealSel.style.marginBottom = '8px';
  favRow.appendChild(mealSel);

  db.foodProducts.where('isFavorite').equals(1).toArray().then(favs => {
    host.querySelector('#fav').innerHTML = favs.length
      ? `<div class="small muted" style="margin:4px 0 8px">Избранное — быстрое добавление</div>` +
        `<div class="chip-row" id="favchips">${favs.map(f => `<button class="chip" data-fav="${f.id}">${esc(f.name)}${f.portionG ? ` · ${f.portionG} г` : ''}</button>`).join('')}</div>`
      : '';
  });

  let curMeal = MEALS[0].key;
  const defaultMeal = () => {
    const h = new Date().getHours();
    if (curDate !== todayStr()) return 'lunch';
    if (h < 11) return 'breakfast';
    if (h < 16) return 'lunch';
    if (h < 22) return 'dinner';
    return 'snack';
  };
  mealSel.value = defaultMeal();
  function curMealName() { return MEALS.find(m => m.key === mealSel.value)?.name || ''; }

  const drawList = async q => {
    const prods = (await db.foodProducts.toArray())
      .filter(p => !q || p.name.toLowerCase().includes(q.toLowerCase()))
      .sort((a, b) => (b.isFavorite ? 1 : 0) - (a.isFavorite ? 1 : 0) || a.name.localeCompare(b.name, 'ru'));
    host.querySelector('#pl').innerHTML = `
      <div class="small muted" style="margin:8px 0">Каталог · на 100 г · ${prods.length}</div>
      ${prods.map(p => `<button class="list-item" data-p="${p.id}" style="width:100%;text-align:left;cursor:pointer">
          <div class="avatar-ico">${icon(p.isFavorite ? 'star' : 'food')}</div>
          <div class="grow"><div class="title">${esc(p.name)}</div>
            <div class="sub mono">${fmtInt(p.kcal100)} ккал · Б ${fmtNum(p.p100)} Ж ${fmtNum(p.f100)} У ${fmtNum(p.c100)}</div></div>
          <span class="muted">›</span>
        </button>`).join('') || '<div class="empty">Ничего не найдено</div>'}
      <button class="btn ghost sm" id="new-prod" style="width:100%;margin-top:8px">${icon('plus', 15)} Новый продукт</button>`;
  };
  drawList('');
  host.querySelector('#pq').addEventListener('input', e => drawList(e.target.value.trim()));

  host.addEventListener('click', e => {
    const fav = e.target.closest('[data-fav]')?.dataset.fav;
    if (fav) { gramsSheet(+fav, main, sheet); return; }
    const p = e.target.closest('[data-p]')?.dataset.p;
    if (p) { gramsSheet(+p, main, sheet); return; }
    if (e.target.closest('#manual')) manualSheet(main, sheet);
    if (e.target.closest('#new-prod')) productSheet(main, null, () => drawList(host.querySelector('#pq').value.trim()));
  });
}

// выбор граммовки продукта
async function gramsSheet(productId, main, parentSheet) {
  const p = await db.foodProducts.get(productId);
  const host = el(`<div>
    <div style="font-weight:800;margin-bottom:6px">${esc(p.name)}</div>
    <div class="small muted" style="margin-bottom:12px">${fmtInt(p.kcal100)} ккал · Б ${fmtNum(p.p100)} · Ж ${fmtNum(p.f100)} · У ${fmtNum(p.c100)} на 100 г</div>
    <div class="field"><label>Граммы</label>${stepperHTML('gr', p.portionG || 100, { step: 10, unit: 'г', dec: 0 })}</div>
    <div class="chip-row" style="margin-bottom:12px">
      ${[50, 100, 150, 200, 250, 300].map(g => `<button class="chip" data-g="${g}">${g} г</button>`).join('')}
    </div>
    <div class="card" style="background:var(--card2);padding:10px" id="prev"></div>
    <button class="btn primary lg mt" id="add" style="width:100%">Добавить</button>
  </div>`);
  const sheet = openSheet('Сколько съели?', host);
  let grams = p.portionG || 100;
  const prev = () => {
    const k = grams / 100;
    host.querySelector('#prev').innerHTML = `<b class="num">${fmtInt(p.kcal100 * k)} ккал</b> · Б ${fmtNum(p.p100 * k)} · Ж ${fmtNum(p.f100 * k)} · У ${fmtNum(p.c100 * k)}`;
  };
  prev();
  bindStepper(host, 'gr', v => { grams = v || 0; prev(); });
  host.addEventListener('click', e => {
    const g = e.target.closest('[data-g]')?.dataset.g;
    if (g) { grams = +g; host.querySelector('#gr .st-val').value = grams; prev(); }
  });
  host.querySelector('#add').addEventListener('click', async () => {
    if (!grams) { toast('Укажите граммы', 'warn'); return; }
    const k = grams / 100;
    await addEntry({
      name: p.name, grams, productId: p.id,
      kcal: Math.round(p.kcal100 * k), protein: round1(p.p100 * k), fat: round1(p.f100 * k), carbs: round1(p.c100 * k),
    });
    sheet.close(); parentSheet.close(); draw(main);
  });
}

async function addEntry(data) {
  const mealSel = document.querySelector('.sheet select#meal');
  const meal = mealSel?.value || 'lunch';
  await db.foodEntries.add({ date: curDate, meal, createdAt: Date.now() + Math.random(), ...data });
  toast('Добавлено', 'ok');
}

// ручной ввод готовых КБЖУ
function manualSheet(main, parentSheet) {
  const host = el(`<div>
    <div class="field"><label>Что съели</label><input type="text" id="m-name" placeholder="Напр. Борщ, чашка"></div>
    <div class="field-row">
      <div class="field"><label>Граммы (необяз.)</label><input type="number" id="m-g" placeholder="—"></div>
      <div class="field"><label>Ккал</label><input type="number" id="m-k" placeholder="0"></div>
    </div>
    <div class="field-row">
      <div class="field"><label>Белки</label><input type="number" id="m-p" placeholder="0" step="0.5"></div>
      <div class="field"><label>Жиры</label><input type="number" id="m-f" placeholder="0" step="0.5"></div>
      <div class="field"><label>Углеводы</label><input type="number" id="m-c" placeholder="0" step="0.5"></div>
    </div>
    <button class="btn primary lg" id="add" style="width:100%">Добавить</button>
  </div>`);
  const sheet = openSheet('Ввод вручную', host);
  host.querySelector('#add').addEventListener('click', async () => {
    const name = host.querySelector('#m-name').value.trim();
    if (!name) { toast('Укажите название', 'warn'); return; }
    await addEntry({
      name, grams: +host.querySelector('#m-g').value || null,
      kcal: +host.querySelector('#m-k').value || 0,
      protein: +host.querySelector('#m-p').value || 0,
      fat: +host.querySelector('#m-f').value || 0,
      carbs: +host.querySelector('#m-c').value || 0,
    });
    sheet.close(); parentSheet.close(); draw(main);
  });
}

// продукт в каталог
function productSheet(main, product, onChange) {
  const p = product || { name: '', kcal100: '', p100: '', f100: '', c100: '', portionG: '', isFavorite: false };
  const host = el(`<div>
    <div class="field"><label>Название продукта</label><input type="text" id="p-name" value="${esc(p.name)}" placeholder="Творог 5%"></div>
    <div class="field-row">
      <div class="field"><label>Ккал / 100 г</label><input type="number" id="p-k" value="${p.kcal100}" placeholder="0"></div>
      <div class="field"><label>Белки</label><input type="number" id="p-p" value="${p.p100}" step="0.5" placeholder="0"></div>
    </div>
    <div class="field-row">
      <div class="field"><label>Жиры</label><input type="number" id="p-f" value="${p.f100}" step="0.5" placeholder="0"></div>
      <div class="field"><label>Углеводы</label><input type="number" id="p-c" value="${p.c100}" step="0.5" placeholder="0"></div>
    </div>
    <div class="field-row">
      <div class="field"><label>Порция по умолчанию, г</label><input type="number" id="p-portion" value="${p.portionG || ''}" placeholder="напр. 180"></div>
      <div class="field" style="justify-content:flex-end">
        <label>Избранное</label>
        <label style="display:flex;align-items:center;gap:8px;background:var(--card2);border:1px solid var(--line);border-radius:10px;padding:10px 12px;cursor:pointer">
          <input type="checkbox" id="p-fav" ${p.isFavorite ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--accent)"> быстрая кнопка
        </label>
      </div>
    </div>
    <button class="btn primary lg" id="save" style="width:100%">${product ? 'Сохранить' : 'Добавить в каталог'}</button>
    ${product ? '<button class="btn danger mt" id="del" style="width:100%">Удалить продукт</button>' : ''}
  </div>`);
  const sheet = openSheet(product ? 'Изменить продукт' : 'Новый продукт (на 100 г)', host);
  host.querySelector('#save').addEventListener('click', async () => {
    const name = host.querySelector('#p-name').value.trim();
    if (!name) { toast('Укажите название', 'warn'); return; }
    const val = {
      name,
      kcal100: +host.querySelector('#p-k').value || 0,
      p100: +host.querySelector('#p-p').value || 0,
      f100: +host.querySelector('#p-f').value || 0,
      c100: +host.querySelector('#p-c').value || 0,
      portionG: +host.querySelector('#p-portion').value || null,
      isFavorite: host.querySelector('#p-fav').checked ? 1 : 0,
    };
    if (product) await db.foodProducts.update(product.id, val);
    else await db.foodProducts.add(val);
    toast('Каталог обновлён', 'ok');
    sheet.close();
    onChange?.();
  });
  const delBtn = host.querySelector('#del');
  if (delBtn) delBtn.addEventListener('click', async () => {
    if (!(await confirmDialog(`Удалить «${p.name}» из каталога?`))) return;
    await db.foodProducts.delete(product.id);
    sheet.close(); onChange?.();
  });
}

// правка записи
async function editEntry(id, main) {
  const e = await db.foodEntries.get(id);
  const host = el(`<div>
    <div class="field"><label>Название</label><input type="text" id="e-name" value="${esc(e.name)}"></div>
    <div class="field-row">
      <div class="field"><label>Приём</label><select id="e-meal">${MEALS.map(m => `<option value="${m.key}" ${e.meal === m.key ? 'selected' : ''}>${m.name}</option>`).join('')}</select></div>
      <div class="field"><label>Граммы</label><input type="number" id="e-g" value="${e.grams ?? ''}"></div>
    </div>
    <div class="field-row">
      <div class="field"><label>Ккал</label><input type="number" id="e-k" value="${e.kcal}"></div>
      <div class="field"><label>Белки</label><input type="number" id="e-p" value="${e.protein}" step="0.5"></div>
    </div>
    <div class="field-row">
      <div class="field"><label>Жиры</label><input type="number" id="e-f" value="${e.fat}" step="0.5"></div>
      <div class="field"><label>Углеводы</label><input type="number" id="e-c" value="${e.carbs}" step="0.5"></div>
    </div>
    <button class="btn primary lg" id="save" style="width:100%">Сохранить</button>
  </div>`);
  const sheet = openSheet('Изменить запись', host);
  host.querySelector('#save').addEventListener('click', async () => {
    const grams = +host.querySelector('#e-g').value || null;
    // если продукт из каталога и меняют граммы — пересчёт
    let kcal = +host.querySelector('#e-k').value || 0;
    let p = +host.querySelector('#e-p').value || 0, f = +host.querySelector('#e-f').value || 0, c = +host.querySelector('#e-c').value || 0;
    if (e.productId && grams && grams !== e.grams) {
      const prod = await db.foodProducts.get(e.productId);
      if (prod) { const k = grams / 100; kcal = Math.round(prod.kcal100 * k); p = round1(prod.p100 * k); f = round1(prod.f100 * k); c = round1(prod.c100 * k); }
    }
    await db.foodEntries.update(id, {
      name: host.querySelector('#e-name').value.trim() || e.name,
      meal: host.querySelector('#e-meal').value, grams,
      kcal, protein: p, fat: f, carbs: c,
    });
    toast('Сохранено', 'ok');
    sheet.close();
    draw(main);
  });
}
