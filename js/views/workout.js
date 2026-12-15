// ============ Тренировка: удобный ввод подходов, Twist Select, PR, таймер ============
import { db, getSettings, getOrCreateWorkout, workoutByDate, lastSession, recordsBefore, recentWeights, e1rm, MUSCLES } from '../db.js';
import { el, $, $$, todayStr, addDaysStr, ruFull, ruDate, fmtNum, round1, esc, toast, openSheet, confirmDialog, stepperHTML, bindStepper, vibrate } from '../util.js';
import { icon } from '../icons.js';

let curDate = todayStr();
let workout = null;
const composer = new Map(); // exerciseId -> { weight, reps, stack, twist, settings }
const pending = new Set();  // выбранные упражнения этой тренировки, пока без подходов
let pendingDate = null;     // дата, к которой относится pending
const collapsed = new Set(); // свёрнутые карточки упражнений (в пределах сессии)

export async function render(main, hash) {
  const m = /date=(\d{4}-\d{2}-\d{2})/.exec(hash || '');
  if (m) curDate = m[1];
  main.innerHTML = `
    <div class="date-nav">
      <button class="icon-btn" data-a="prev">‹</button>
      <div class="date-label" data-a="pick">${icon('calendar', 16)}<span id="dlabel"></span></div>
      <button class="icon-btn" data-a="next">›</button>
      <button class="icon-btn" data-a="today" title="Сегодня">●</button>
      <a class="icon-btn" href="#/workouts" title="История" style="text-decoration:none">${icon('book', 18)}</a>
    </div>
    <div id="blocks"></div>
    <button class="btn primary lg" id="add-ex" style="width:100%;margin-top:4px">${icon('plus', 16)} Упражнение</button>
    <div id="finish-zone"></div>
    <div class="card" id="w-notes-card">
      <details class="accordion" style="margin:0">
        <summary>Заметки о тренировке</summary>
        <textarea id="w-notes" rows="2" placeholder="Как прошёл зал…" style="margin-top:8px"></textarea>
        <button class="btn sm mt" id="w-notes-save">Сохранить заметку</button>
      </details>
    </div>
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
  $('#add-ex', main).addEventListener('click', () => pickExercise(main));
  $('#w-notes-save', main).addEventListener('click', async () => {
    if (!workout) workout = await getOrCreateWorkout(curDate);
    await db.workouts.update(workout.id, { notes: $('#w-notes', main).value });
    toast('Заметка сохранена', 'ok');
  });
  await draw(main);
}

async function draw(main) {
  workout = await workoutByDate(curDate);
  if (pendingDate !== curDate) { pending.clear(); pendingDate = curDate; }
  $('#dlabel', main).textContent = ruFull(curDate);
  $('#w-notes', main).value = workout?.notes || '';
  const sets = workout
    ? await db.sets.where('workoutId').equals(workout.id).toArray()
    : [];
  sets.sort((a, b) => a.createdAt - b.createdAt || a.id - b.id);

  // группировка по упражнениям
  const blocks = [];
  const byIdx = new Map();
  for (const s of sets) {
    if (!byIdx.has(s.exerciseId)) { byIdx.set(s.exerciseId, blocks.length); blocks.push({ exerciseId: s.exerciseId, sets: [] }); }
    blocks[byIdx.get(s.exerciseId)].sets.push(s);
  }
  // упражнения, выбранные для этой тренировки, но пока без подходов
  for (const exId of pending) {
    if (!byIdx.has(exId)) { byIdx.set(exId, blocks.length); blocks.push({ exerciseId: exId, sets: [] }); }
  }
  const exMap = new Map((await db.exercises.toArray()).map(e => [e.id, e]));

  const host = $('#blocks', main);
  host.innerHTML = '';
  if (!blocks.length) {
    host.appendChild(el(`<div class="card empty">${icon('dumbbell', 26)}<div style="margin-top:8px">
      ${curDate === todayStr() ? 'Тренировка ещё не начата.<br>Добавьте первое упражнение' : 'На эту дату тренировки нет.<br>Можно записать задним числом'}
    </div>`));
  }
  let totalVol = 0, totalSets = sets.length;
  for (const b of blocks) {
    totalVol += b.sets.reduce((acc, s) => acc + s.weightKg * s.reps, 0);
    host.appendChild(await blockEl(b, exMap.get(b.exerciseId), main));
  }
  const finishZone = $('#finish-zone', main);
  finishZone.innerHTML = '';
  if (blocks.length) {
    finishZone.appendChild(el(`<div class="card" style="text-align:center">
      <div class="stat-grid">
        <div class="stat"><div class="s-val">${totalSets}</div><div class="s-name">подходов</div></div>
        <div class="stat"><div class="s-val">${fmtNum(Math.round(totalVol), 0)}</div><div class="s-name">объём, кг</div></div>
      </div>
      <button class="btn ok mt" id="finish" style="width:100%">Завершить тренировку</button>
    </div>`));
    $('#finish', finishZone).addEventListener('click', () => finishSheet(sets, exMap));
  }
}

// ---------- Блок упражнения ----------
async function blockEl(b, ex, main) {
  const s = await getSettings();
  const last = await lastSession(b.exerciseId, curDate);
  const rec = await recordsBefore(b.exerciseId, curDate);
  const chips = await recentWeights(b.exerciseId);
  const wrap = el(`<div class="ex-block" data-ex="${b.exerciseId}"></div>`);

  // состояние композера: вес и ручка — из одного последнего подхода
  // (сегодняшнего, если уже писали, иначе из прошлой тренировки)
  let c = composer.get(b.exerciseId);
  if (!c) {
    const prevSet = b.sets.at(-1) || last?.sets.at(-1) || null;
    const prevMs = prevSet?.machineSettings || {};
    c = { weight: prevSet?.weightKg ?? null, reps: prevSet?.reps ?? null,
      twist: prevMs.twist ?? 0,
      settings: { ...prevMs } };
    composer.set(b.exerciseId, c);
  }

  const twistMap = s.twistMap;
  const lastTxt = last
    ? `В прошлый раз (${ruDate(last.date)}): ` + last.sets.map(x => `${fmtNum(x.weightKg)}×${x.reps}`).join(', ') +
      (Object.values(c.settings || {}).some(v => v !== '' && v != null) ? ` · ${settingsTxt(ex, c.settings)}` : '')
    : 'Первый раз — задайте веса, дальше подставлю сам.';

  const isCollapsed = collapsed.has(b.exerciseId);
  wrap.innerHTML = `
    <div class="ex-head">
      <span class="fold">▾</span>
      <span class="name">${esc(ex.name)}</span>
      ${b.sets.length ? `<span class="tag" data-cnt>${b.sets.length} подх.</span>` : ''}
      ${ex.counterweight ? '<span class="tag" title="Тренажёр с противовесом: чем меньше выбранный вес, тем тяжелее">противовес</span>' : ''}
      <span class="tag">${ex.muscleGroup}</span>
      <button class="icon-btn" data-a="menu" style="width:34px;height:34px">⋯</button>
    </div>
    <div class="ex-last">${lastTxt}
      ${last ? `<button class="btn sm" data-a="repeat">Повторить схему</button>` : ''}
    </div>
    ${ex.twist ? twistInfoHTML(ex) : ''}
    ${settingsHTML(ex, c)}
    <div class="set-list"></div>
    <div class="composer card2" style="background:var(--card2);border-radius:14px;padding:10px;margin:10px 0 8px;border:1px solid var(--line-soft)">
      <div style="display:flex;gap:8px;align-items:flex-start">
        <div style="flex:1.2;min-width:0">
          <div class="small muted" style="font-weight:700;margin-bottom:4px">${ex.counterweight ? 'Противовес, кг <span style="font-weight:400">(меньше = тяжелее)</span>' : 'Вес, кг'}</div>
          ${stepperHTML('cw-' + b.exerciseId, c.weight ?? '', { step: ex.step || 5, unit: 'кг', dec: 1 })}
          ${chips.length ? `<div class="chip-row" style="margin-top:6px">${chips.map(w => `<button class="chip" data-w="${w}">${fmtNum(w)}</button>`).join('')}</div>` : ''}
        </div>
        <div style="flex:1;min-width:0">
          <div class="small muted" style="font-weight:700;margin-bottom:4px">Повторы</div>
          ${stepperHTML('cr-' + b.exerciseId, c.reps ?? '', { step: 1, unit: 'раз', dec: 0 })}
        </div>
      </div>
      ${ex.twist ? `
      <details class="accordion" style="margin-top:8px">
        <summary>Ручка Twist Select (Cybex)</summary>
        <div style="margin-top:8px">
          <div class="small muted" style="font-weight:700;margin-bottom:6px">Позиция ручки — добавка к весу</div>
          <div class="twist-seg" data-twist>
            ${[0, 5, 10, 15].map(p => `<button data-p="${p}" class="${c.twist == p ? 'active' : ''}">${p}</button>`).join('')}
          </div>
          <div class="small muted mt">Ручка добавляет ≈2,3 / 4,5 / 6,8 кг (5/10/15 фунтов) поверх плиты — <b class="num" id="tw-${b.exerciseId}">${twistAddTxt(c, twistMap)}</b> к полю «Вес, кг» автоматически. В «Вес, кг» вводите плиту стека.</div>
        </div>
      </details>` : ''}
      <div class="btn-row mt" style="gap:8px">
        <button class="btn primary lg" data-a="save-set" style="flex:2">Сохранить подход</button>
      </div>
      <button class="btn ghost sm mt" data-a="same" style="width:100%">+ Подход как предыдущий</button>
      <div style="margin-top:12px">
        <div class="small muted" style="margin-bottom:6px">Схемой целиком · вес возьмётся из поля «Вес, кг»</div>
        <div class="chip-row">
          ${[['3', '10'], ['3', '12'], ['4', '10'], ['3', '15']].map(([n, m]) => `<button class="chip" data-scheme="${n}x${m}">${n}×${m}</button>`).join('')}
          <button class="chip" data-scheme="custom">Своё…</button>
        </div>
      </div>
      <details class="accordion" id="sch-acc-${b.exerciseId}" style="margin-top:8px">
        <summary>Своя схема N×M @ вес</summary>
        <div class="field-row" style="margin-top:8px">
          <div class="field"><label>Подходов</label><input type="number" id="sch-n-${b.exerciseId}" value="3" min="1" max="20"></div>
          <div class="field"><label>Повторов</label><input type="number" id="sch-m-${b.exerciseId}" value="12" min="1" max="100"></div>
          <div class="field"><label>Вес, кг</label><input type="number" id="sch-w-${b.exerciseId}" value="${c.weight ?? ''}" step="${ex.step || 5}"></div>
        </div>
        <button class="btn sm" data-a="scheme" style="width:100%">Создать подходы</button>
      </details>
    </div>
  `;

  const setList = $('.set-list', wrap);
  renderSets(setList, b, ex, rec);

  // сворачивание карточки по тапу на шапку (кнопка ⋯ не считается)
  if (isCollapsed) wrap.classList.add('collapsed');
  wrap.querySelector('.ex-head').addEventListener('click', e => {
    if (e.target.closest('[data-a="menu"]')) return;
    if (collapsed.has(b.exerciseId)) collapsed.delete(b.exerciseId);
    else collapsed.add(b.exerciseId);
    wrap.classList.toggle('collapsed');
    const cnt = wrap.querySelector('[data-cnt]');
    if (cnt) cnt.textContent = `${b.sets.length} подх.`;
    vibrate(6);
  });

  // настройки тренажёра (номера сидений/дуг + позиция Twist, уходит в каждый подход)
  $$('[data-set]', wrap).forEach(inp => inp.addEventListener('input', () => {
    c.settings[+inp.dataset.set] = inp.value === '' ? null : inp.value;
    const lab = wrap.querySelector('[data-set-label]');
    if (lab) lab.textContent = settingsTxt(ex, c.settings) ? '· ' + settingsTxt(ex, c.settings) : '';
  }));

  // ---- события блока ----
  bindStepper(wrap, 'cw-' + b.exerciseId, v => { c.weight = v; });
  bindStepper(wrap, 'cr-' + b.exerciseId, v => { c.reps = v; });
  wrap.addEventListener('click', async e => {
    // пресеты схем 3×10 / 3×12 / … и «Своё…»
    const sch = e.target.closest('[data-scheme]')?.dataset.scheme;
    if (sch) {
      if (sch === 'custom') {
        wrap.querySelector('#sch-acc-' + b.exerciseId)?.setAttribute('open', '');
        wrap.querySelector('#sch-acc-' + b.exerciseId)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        return;
      }
      const [n, m] = sch.split('x').map(Number);
      const w = c.weight ?? last?.sets.at(-1)?.weightKg;
      if (!w) { toast('Сначала укажите вес', 'warn'); return; }
      for (let i = 0; i < n; i++) await saveSet(b, ex, w, m, rec, true);
      toast(`Создано ${n}×${m} @ ${fmtNum(w)} кг`, 'ok');
      collapsed.delete(b.exerciseId);
      await drawKeepScroll(main, b.exerciseId);
      return;
    }
    const chip = e.target.closest('[data-w]');
    if (chip) {
      c.weight = +chip.dataset.w;
      const inp = wrap.querySelector('#cw-' + b.exerciseId + ' .st-val');
      inp.value = fmtNum(c.weight);
      vibrate(8);
    }
    const tw = e.target.closest('[data-p]');
    if (tw) {
      applyTwistHandle(wrap, c, +tw.dataset.p, twistMap);
      vibrate(8);
    }
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'save-set') {
      if (c.weight == null || !c.reps) { toast('Укажите вес и повторы', 'warn'); return; }
      if (c.weight <= 0) { toast('Вес должен быть больше нуля', 'warn'); return; }
      await saveSet(b, ex, c.weight, c.reps, rec);
      collapsed.delete(b.exerciseId);
      await drawKeepScroll(main, b.exerciseId);
    }
    if (a === 'same') {
      const lastSet = b.sets.at(-1) || last?.sets.at(-1);
      if (!lastSet) { toast('Нет предыдущего подхода', 'warn'); return; }
      await saveSet(b, ex, lastSet.weightKg, lastSet.reps, rec);
      collapsed.delete(b.exerciseId);
      await drawKeepScroll(main, b.exerciseId);
    }
    if (a === 'scheme') {
      const n = Math.min(20, Math.max(1, +$(`#sch-n-${b.exerciseId}`, wrap).value || 3));
      const mm = Math.max(1, +$(`#sch-m-${b.exerciseId}`, wrap).value || 12);
      const w = +$(`#sch-w-${b.exerciseId}`, wrap).value;
      if (!w) { toast('Укажите вес схемы', 'warn'); return; }
      for (let i = 0; i < n; i++) await saveSet(b, ex, w, mm, rec, true);
      toast(`Добавлено ${n}×${mm} @ ${fmtNum(w)} кг`, 'ok');
      collapsed.delete(b.exerciseId);
      await drawKeepScroll(main, b.exerciseId);
    }
    if (a === 'repeat' && last) {
      for (const ls of last.sets) await saveSet(b, ex, ls.weightKg, ls.reps, rec, true);
      toast('Схема прошлой тренировки повторена', 'ok');
      collapsed.delete(b.exerciseId);
      await drawKeepScroll(main, b.exerciseId);
    }
    if (a === 'menu') blockMenu(b, ex, main);
    // правка сохранённых подходов
    const row = e.target.closest('.set-row');
    if (row) {
      const sid = +row.dataset.id;
      const stBtn = e.target.closest('.st-btn');
      if (stBtn) {
        const s2 = b.sets.find(x => x.id === sid);
        const field = stBtn.closest('.stepper').id.startsWith('sw-') ? 'weightKg' : 'reps';
        const stepVal = field === 'weightKg' ? (ex.step || 5) : 1;
        const minVal = field === 'weightKg' ? 0.5 : 1;
        const nv = round1(Math.max(minVal, s2[field] + stepVal * parseFloat(stBtn.dataset.d)));
        await db.sets.update(sid, { [field]: nv });
        s2[field] = nv;
        vibrate(8);
        renderSets(setList, b, ex, rec);
      }
      if (e.target.closest('[data-dup]')) {
        const s2 = b.sets.find(x => x.id === sid);
        await addSet(b.exerciseId, { ...s2, id: undefined });
        await drawKeepScroll(main, b.exerciseId);
      }
      if (e.target.closest('[data-del]')) {
        await db.sets.delete(sid);
        b.sets = b.sets.filter(x => x.id !== sid);
        if (!b.sets.length) { draw(main); } else renderSets(setList, b, ex, rec);
        toast('Подход удалён');
      }
    }
  });
  return wrap;
}

// перерисовать тренировку, сохранив на экране позицию карточки упражнения
async function drawKeepScroll(main, exerciseId) {
  const old = main.querySelector(`.ex-block[data-ex="${exerciseId}"]`);
  const oldTop = old?.getBoundingClientRect().top ?? null;
  const y = window.scrollY;
  await draw(main);
  const fresh = main.querySelector(`.ex-block[data-ex="${exerciseId}"]`);
  if (fresh && oldTop != null) {
    const d = fresh.getBoundingClientRect().top - oldTop;
    if (Math.abs(d) > 1) window.scrollBy(0, d);
  } else {
    window.scrollTo(0, y);
  }
}
// установить позицию ручки Twist: добавка к весу меняется на разницу,
// «Вес, кг» корректируется на живую (30 → ручка 5 → 32,3 → ручка 15 → 36,1)
function applyTwistHandle(wrap, c, newPos, twistMap) {
  const oldAdd = +twistMap[c.twist] || 0;
  const newAdd = +twistMap[newPos] || 0;
  c.twist = newPos;
  $$('.twist-seg [data-p]', wrap).forEach(x => x.classList.toggle('active', +x.dataset.p === c.twist));
  if (c.weight != null) {
    c.weight = round1(Math.max(0.5, (c.weight - oldAdd) + newAdd));
    const inp = wrap.querySelector('[id^="cw-"] .st-val');
    if (inp) inp.value = fmtNum(c.weight);
  }
  const out = wrap.querySelector('[id^="tw-"]');
  if (out) out.textContent = twistAddTxt(c, twistMap);
}
function twistAddTxt(c, twistMap) {
  const add = +twistMap[c.twist] || 0;
  return add ? `+${fmtNum(add)} кг` : 'без добавки';
}
function twistInfoHTML(ex) {
  return `<div class="ex-last" style="font-size:11.5px">Twist Select: ручка 0/5/10/15 добавляет ≈2,3/4,5/6,8 кг сверх плиты стека</div>`;
}
function settingsTxt(ex, st) {
  const parts = [];
  (ex.settingsLabels || []).forEach((l, i) => { if (st?.[i] != null && st?.[i] !== '') parts.push(`${l}: ${st[i]}`); });
  if (st?.twist) parts.push(`Twist: ${st.twist}`);
  return parts.join(', ');
}
function settingsHTML(ex, c) {
  const labels = ex.settingsLabels || [];
  if (!labels.length) return '';
  return `<details class="accordion"><summary>Настройки тренажёра <span data-set-label>${settingsTxt(ex, c.settings) ? '· ' + esc(settingsTxt(ex, c.settings)) : ''}</span></summary>
    <div class="field-row" style="margin-top:8px">
      ${labels.map((l, i) => `<div class="field"><label>${esc(l)}</label><input type="number" data-set="${i}" value="${c.settings?.[i] ?? ''}" placeholder="—"></div>`).join('')}
    </div>
  </details>`;
}

function renderSets(host, b, ex, rec) {
  b.sets.sort((a, x) => a.createdAt - x.createdAt || a.id - x.id);
  host.innerHTML = b.sets.map((s, i) => {
    const e = e1rm(s.weightKg, s.reps);
    const isPR = ex.counterweight
      ? (rec.minW != null && s.weightKg < rec.minW)
      : ((rec.maxW && s.weightKg > rec.maxW) || (rec.maxE && e > rec.maxE));
    const st = s.machineSettings || {};
    const stTxt = [
      ...(ex.settingsLabels || []).map((l, j) => st[j] != null && st[j] !== '' ? `${l} ${st[j]}` : '').filter(Boolean),
      st.twist ? `Twist ${st.twist}` : '',
    ].filter(Boolean).join(' · ');
    return `<div class="set-row ${isPR ? 'pr' : ''}" data-id="${s.id}">
      <span class="set-num">${i + 1}</span>
      ${stepperHTML('sw-' + s.id, s.weightKg, { step: ex.step || 5, unit: '', dec: 1, w: 'flex:1.3' })}
      ${stepperHTML('sr-' + s.id, s.reps, { step: 1, unit: '', dec: 0, w: 'flex:1' })}
      <span class="set-pr-col">${isPR ? '<span class="pr-badge">PR</span>' : ''}</span>
      <span class="set-actions">
        <button data-dup title="Дублировать">${icon('copy', 14)}</button>
        <button data-del title="Удалить">${icon('trash', 14)}</button>
      </span>
      ${stTxt ? `<span class="small muted" style="display:none">${stTxt}</span>` : ''}
    </div>`;
  }).join('');
  // значения степперов уже в HTML; правки обрабатываются кликами по .st-btn
  // ручной ввод в сохранённых строках тоже поддержим:
  $$('.set-row .st-val', host).forEach(inp => {
    inp.addEventListener('change', async () => {
      const row = inp.closest('.set-row');
      const sid = +row.dataset.id;
      const s2 = b.sets.find(x => x.id === sid);
      const field = inp.closest('.stepper').id.startsWith('sw-') ? 'weightKg' : 'reps';
      const v = parseFloat(String(inp.value).replace(',', '.'));
      if (!isNaN(v) && v > 0) { await db.sets.update(sid, { [field]: round1(v) }); s2[field] = round1(v); }
      renderSets(host, b, ex, rec);
    });
  });
}

async function addSet(exerciseId, data) {
  workout = workout || await getOrCreateWorkout(curDate);
  return db.sets.add({
    workoutId: workout.id,
    exerciseId,
    date: curDate,
    weightKg: round1(data.weightKg),
    reps: data.reps,
    machineSettings: data.machineSettings || {},
    createdAt: Date.now() + Math.random(),
  });
}

async function saveSet(b, ex, weight, reps, rec, silent) {
  const c = composer.get(b.exerciseId);
  pending.delete(b.exerciseId);
  const e = e1rm(weight, reps);
  const isPR = ex.counterweight
    ? (rec.minW != null && weight < rec.minW)
    : ((rec.maxW && weight > rec.maxW) || (rec.maxE && e > rec.maxE));
  const ms = { ...c.settings };
  if (ex.twist) ms.twist = c.twist; // позиция ручки 0/5/10/15 — сохраняется с подходом
  await addSet(b.exerciseId, { weightKg: weight, reps, machineSettings: ms });
  b.sets = await db.sets.where('workoutId').equals(workout.id)
    .and(s => s.exerciseId === b.exerciseId).toArray();
  vibrate(12);
  if (!silent) {
    if (isPR) {
      toast(ex.counterweight
        ? `Новый рекорд: противовес ${fmtNum(weight)} кг — легче!`
        : `Новый рекорд: ${fmtNum(weight)} кг × ${reps}`, 'ok');
      vibrate([30, 40, 30]);
    }
    else toast('Подход сохранён', 'ok');
  }
}

function blockMenu(b, ex, main) {
  const sheet = openSheet(ex.name, `
    <button class="btn ghost" id="bm-edit" style="width:100%;margin-bottom:8px">${icon('pencil', 15)} Изменить упражнение</button>
    <button class="btn danger" id="bm-del" style="width:100%">Убрать из тренировки</button>
  `);
  sheet.sheet.querySelector('#bm-edit').addEventListener('click', () => { sheet.close(); location.hash = '#/more/exercises?edit=' + ex.id; });
  sheet.sheet.querySelector('#bm-del').addEventListener('click', async () => {
    sheet.close();
    if (!b.sets.length) { // ещё без подходов — просто убрать блок
      pending.delete(b.exerciseId);
      composer.delete(b.exerciseId);
      toast('Убрано из тренировки');
      draw(main);
      return;
    }
    if (!(await confirmDialog(`Убрать «${ex.name}» и все его подходы из этой тренировки?`))) return;
    await db.sets.where('workoutId').equals(workout.id).and(s => s.exerciseId === b.exerciseId).delete();
    composer.delete(b.exerciseId);
    toast('Убрано из тренировки');
    draw(main);
  });
}

// ---------- Сводка завершённой тренировки ----------
function finishSheet(sets, exMap) {
  const byEx = new Map();
  for (const s of sets) {
    if (!byEx.has(s.exerciseId)) byEx.set(s.exerciseId, []);
    byEx.get(s.exerciseId).push(s);
  }
  const vol = sets.reduce((a, s) => a + s.weightKg * s.reps, 0);
  const times = sets.map(s => s.createdAt).filter(Boolean);
  const durMin = times.length > 1 ? Math.max(1, Math.round((Math.max(...times) - Math.min(...times)) / 60000)) : null;
  // PR-строки видны в текущей отрисовке экрана зала
  const prCount = document.querySelectorAll('.set-row.pr').length;
  const rows = [...byEx.entries()].map(([exId, arr]) => {
    const top = Math.max(...arr.map(x => x.weightKg));
    return `<div class="list-item" style="margin-bottom:6px">
      <div class="grow">
        <div class="title">${esc(exMap.get(exId)?.name || '?')}</div>
        <div class="sub mono">${arr.length} подх. · топ ${fmtNum(top)} кг · ${fmtNum(Math.round(arr.reduce((a, x) => a + x.weightKg * x.reps, 0)), 0)} кг</div>
      </div>
    </div>`;
  }).join('');
  const host = el(`<div>
    <div class="stat-grid" style="margin-bottom:12px">
      <div class="stat"><div class="s-val">${sets.length}</div><div class="s-name">подходов</div></div>
      <div class="stat"><div class="s-val">${byEx.size}</div><div class="s-name">упражнений</div></div>
      <div class="stat"><div class="s-val">${fmtNum(Math.round(vol), 0)}</div><div class="s-name">объём, кг</div></div>
      <div class="stat"><div class="s-val">${prCount || '—'}</div><div class="s-name">${prCount ? 'рекордов' : 'без PR'}</div></div>
    </div>
    ${durMin ? `<div class="hint" style="margin-bottom:10px">Длительность: ~${durMin} мин${prCount ? ` · ${prCount} новый рекорд` : ''}</div>` : ''}
    ${rows}
    <button class="btn primary lg" id="fs-done" style="width:100%;margin-top:8px">На главную</button>
    <button class="btn ghost" id="fs-stay" style="width:100%;margin-top:8px">Вернуться к записи</button>
  </div>`);
  const sheet = openSheet('Тренировка записана', host);
  host.querySelector('#fs-done').addEventListener('click', () => { sheet.close(); location.hash = '#/today'; });
  host.querySelector('#fs-stay').addEventListener('click', () => sheet.close());
}

// ---------- Выбор упражнения ----------
async function pickExercise(main) {
  const all = (await db.exercises.toArray()).filter(e => !e.archived)
    .sort((a, b) => (a.sortOrder || 999) - (b.sortOrder || 999));
  const recentIds = [...new Set((await db.sets.orderBy('date').reverse().limit(400).toArray()).map(s => s.exerciseId))].slice(0, 5);
  const host = el(`<div>
    <input type="text" id="ex-q" placeholder="Поиск упражнения" style="width:100%;margin-bottom:10px">
    <div class="chip-row" id="ex-groups" style="margin-bottom:10px">
      <button class="chip active" data-g="">Все</button>
      ${MUSCLES.map(m => `<button class="chip" data-g="${m}">${m}</button>`).join('')}
    </div>
    <div id="ex-list"></div>
  </div>`);
  const sheet = openSheet('Добавить упражнение', host);

  const list = host.querySelector('#ex-list');
  const drawList = (q = '', g = '') => {
    const ql = q.trim().toLowerCase();
    const filtered = all.filter(e =>
      (!g || e.muscleGroup === g) &&
      (!ql || e.name.toLowerCase().includes(ql) || (e.aliases || '').toLowerCase().includes(ql)));
    const recent = filtered.filter(e => recentIds.includes(e.id));
    const others = filtered.filter(e => !recentIds.includes(e.id));
    const item = e => `<button class="list-item" data-add="${e.id}" style="width:100%;text-align:left;cursor:pointer">
        <div class="avatar-ico">${icon('dumbbell')}${e.twist ? '<span class="plate-flag"></span>' : ''}</div>
        <div class="grow"><div class="title">${esc(e.name)}</div><div class="sub">${e.muscleGroup} · ${e.equipment}</div></div>
        <span class="muted">+</span>
      </button>`;
    list.innerHTML =
      (recent.length ? `<div class="small muted" style="margin:6px 0">Недавние</div>` + recent.map(item).join('') : '') +
      (others.length ? `<div class="small muted" style="margin:10px 0 6px">Все</div>` + others.map(item).join('') : '') ||
      '<div class="empty">Не найдено. Добавьте новое в разделе «Ещё → Упражнения».</div>';
  };
  drawList();
  host.querySelector('#ex-q').addEventListener('input', e => {
    const g = host.querySelector('#ex-groups .chip.active')?.dataset.g || '';
    drawList(e.target.value, g);
  });
  host.querySelector('#ex-groups').addEventListener('click', e => {
    const ch = e.target.closest('.chip'); if (!ch) return;
    host.querySelectorAll('#ex-groups .chip').forEach(c => c.classList.toggle('active', c === ch));
    drawList(host.querySelector('#ex-q').value, ch.dataset.g);
  });
  list.addEventListener('click', async e => {
    const add = e.target.closest('[data-add]')?.dataset.add;
    if (!add) return;
    const ex = all.find(x => x.id === +add);
    sheet.close();
    workout = workout || await getOrCreateWorkout(curDate);
    // лёгкий пустой сет не создаём — просто заготовка композера с прошлыми весами
    const last = await lastSession(+add, curDate);
    if (!last) {
      // первое упражнение — сразу блок с пустым композером
      pending.add(+add);
      toast(`«${ex.name}» добавлено`);
      draw(main);
      $$('.ex-block', main).at(-1)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    // было раньше — предлагаем продолжить
    const stTxt = Object.values(last.sets.at(-1)?.machineSettings || {}).some(v => v != null && v !== '' && v !== 0)
      ? ' · ' + settingsTxt(ex, last.sets.at(-1)?.machineSettings || {}) : '';
    const host = el(`<div>
      <div class="ex-last" style="margin:0 0 12px">В прошлый раз (${ruDate(last.date)}):<br>
        <b class="mono" style="color:var(--text)">${last.sets.map(x => fmtNum(x.weightKg) + '×' + x.reps).join(', ')}</b>${stTxt}
      </div>
      <button class="btn primary lg" data-r="repeat" style="width:100%">Повторить схему (${last.sets.length} подх.)</button>
      <button class="btn ghost mt" data-r="fresh" style="width:100%">Начать с нуля · веса подставятся</button>
    </div>`);
    const sh = openSheet(ex.name, host);
    host.addEventListener('click', async ev => {
      const r = ev.target.closest('[data-r]')?.dataset.r;
      if (!r) return;
      sh.close();
      if (r === 'repeat') {
        workout = workout || await getOrCreateWorkout(curDate);
        for (const ls of last.sets) await addSet(+add, ls);
        pending.delete(+add);
        toast('Схема прошлой тренировки повторена', 'ok');
      } else {
        const ms = last.sets.at(-1)?.machineSettings || {};
        composer.set(+add, {
          weight: last.sets.at(-1)?.weightKg ?? null, reps: last.sets.at(-1)?.reps ?? null,
          twist: ms.twist ?? 0, settings: { ...ms },
        });
        pending.add(+add);
        toast('Веса прошлой тренировки подставлены');
      }
      draw(main);
      $$('.ex-block', main).at(-1)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });
}
