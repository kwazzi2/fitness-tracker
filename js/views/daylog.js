// ============ Дневник дня: вес, шаги, замеры, заметки ============
import { db, dayLog } from '../db.js';
import { el, $, $$, todayStr, addDaysStr, ruFull, fmtNum, stepperHTML, bindStepper, toast } from '../util.js';
import { icon } from '../icons.js';

let curDate = todayStr();

export async function render(main) {
  main.innerHTML = `
    <div class="date-nav">
      <button class="icon-btn" data-a="prev">‹</button>
      <div class="date-label" data-a="pick">${icon('calendar', 16)}<span id="dlabel"></span></div>
      <button class="icon-btn" data-a="next">›</button>
      <button class="icon-btn" data-a="today" title="Сегодня">●</button>
    </div>
    <div class="card" id="form"></div>
    <div class="card" id="hist"></div>
  `;
  const nav = $('.date-nav', main);
  nav.addEventListener('click', async e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'prev') { curDate = addDaysStr(curDate, -1); await draw(main); }
    if (a === 'next') { curDate = addDaysStr(curDate, 1); await draw(main); }
    if (a === 'today') { curDate = todayStr(); await draw(main); }
    if (a === 'pick') {
      const inp = el(`<input type="date" value="${curDate}" style="position:absolute;opacity:0">`);
      nav.appendChild(inp);
      inp.showPicker?.(); inp.click?.();
      inp.addEventListener('change', () => { if (inp.value) { curDate = inp.value; draw(main); } inp.remove(); });
    }
  });
  await draw(main);
}

async function draw(main) {
  const log = await dayLog(curDate);
  $('#dlabel', main).textContent = ruFull(curDate);
  const form = $('#form', main);
  form.innerHTML = `
    <div class="field-row">
      <div class="field"><label>Вес тела, кг</label>${stepperHTML('st-w', log.bodyWeight ?? '', { step: 0.1, unit: 'кг' })}</div>
      <div class="field"><label>Шаги</label>${stepperHTML('st-s', log.steps ?? '', { step: 500, unit: 'шаг', max: 200000 })}</div>
    </div>
    <details class="accordion"><summary>Замеры (необязательно)</summary>
      <div class="grid-3" style="margin-top:8px">
        <div class="field"><label>Талия</label><input type="number" id="in-waist" value="${log.waist ?? ''}" step="0.5" placeholder="см"></div>
        <div class="field"><label>Грудь</label><input type="number" id="in-chest" value="${log.chest ?? ''}" step="0.5" placeholder="см"></div>
        <div class="field"><label>Бёдра</label><input type="number" id="in-hips" value="${log.hips ?? ''}" step="0.5" placeholder="см"></div>
      </div>
    </details>
    <div class="field"><label>Заметки дня</label>
      <textarea id="d-notes" rows="2" placeholder="Самочувствие, сон, настроение…">${log.notes ?? ''}</textarea>
    </div>
    <button class="btn primary lg" id="d-save" style="width:100%">Сохранить</button>
  `;
  const vals = { bodyWeight: log.bodyWeight ?? null, steps: log.steps ?? null, waist: log.waist ?? null, chest: log.chest ?? null, hips: log.hips ?? null };
  bindStepper(form, 'st-w', v => vals.bodyWeight = v);
  bindStepper(form, 'st-s', v => vals.steps = v);
  for (const [id, key] of [['in-waist', 'waist'], ['in-chest', 'chest'], ['in-hips', 'hips']]) {
    form.querySelector('#' + id)?.addEventListener('input', e => { vals[key] = e.target.value === '' ? null : +e.target.value; });
  }
  $('#d-save', form).addEventListener('click', async () => {
    const notes = $('#d-notes', form).value;
    await db.dayLogs.put({ date: curDate, ...vals, notes });
    toast('День сохранён', 'ok');
    drawHist(main);
  });
  await drawHist(main);
}

async function drawHist(main) {
  const rows = (await db.dayLogs.orderBy('date').reverse().limit(10).toArray())
    .filter(r => r.bodyWeight != null || r.steps != null);
  $('#hist', main).innerHTML = `
    <div class="card-title"><h3>Последние записи</h3></div>
    ${rows.length ? `<div class="table-wrap"><table class="hist">
      <tr><th>Дата</th><th>Вес</th><th>Шаги</th><th>Талия</th></tr>
      ${rows.map(r => `<tr>
        <td>${ruFull(r.date)}</td>
        <td>${r.bodyWeight != null ? fmtNum(r.bodyWeight) : '—'}</td>
        <td>${r.steps != null ? r.steps.toLocaleString('ru-RU') : '—'}</td>
        <td>${r.waist != null ? fmtNum(r.waist) : '—'}</td>
      </tr>`).join('')}
    </table></div>` : `<div class="empty">${icon('table', 24)}<div style="margin-top:8px">Записей пока нет</div></div>`}
  `;
}
