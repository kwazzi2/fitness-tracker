// ============ Справочник упражнений: добавить/изменить/удалить/архив ============
import { db, MUSCLES, EQUIPMENT, TWIST_POSITIONS } from '../db.js';
import { el, $, $$, esc, toast, openSheet, confirmDialog } from '../util.js';
import { icon } from '../icons.js';

export async function render(main, hash) {
  const editId = +/edit=(\d+)/.exec(hash || '')?.[1];
  const list = (await db.exercises.toArray()).sort((a, b) =>
    (a.muscleGroup === b.muscleGroup ? (a.sortOrder || 999) - (b.sortOrder || 999) : MUSCLES.indexOf(a.muscleGroup) - MUSCLES.indexOf(b.muscleGroup)));

  main.innerHTML = `
    <button class="btn primary lg" id="ex-add" style="width:100%;margin-bottom:12px">${icon('plus', 16)} Новое упражнение</button>
    <input type="text" id="ex-search" placeholder="Поиск" style="width:100%;margin-bottom:12px">
    <div id="ex-list"></div>
    <div class="hint mt" style="text-align:center;padding:0 12px">Twist Select — ручка 0/5/10/15 на стеке Cybex (Eagle NX / Prestige / VR3), добавляет 0/5/10/15 фунтов (≈2,3/4,5/6,8 кг) поверх выбранной плиты. Отметьте «Twist Select» у блочных тренажёров — в тренировке появится помощник ввода веса.</div>
  `;
  const host = $('#ex-list', main);
  const searchEl = $('#ex-search', main);
  searchEl.addEventListener('input', () => drawList());
  const counts = new Map();
  for (const s of await db.sets.toArray()) counts.set(s.exerciseId, (counts.get(s.exerciseId) || 0) + 1);

  function drawList() {
    const q = (searchEl?.value || '').trim().toLowerCase();
    host.innerHTML = '';
    let lastGroup = '';
    let shown = 0;
    for (const e of list) {
      if (q && !e.name.toLowerCase().includes(q) && !(e.aliases || '').toLowerCase().includes(q)) continue;
      shown++;
      if (e.muscleGroup !== lastGroup) {
        lastGroup = e.muscleGroup;
        host.appendChild(el(`<div class="small muted" style="margin:16px 4px 8px">${esc(e.muscleGroup)}</div>`));
      }
      const item = el(`<div class="list-item ${e.archived ? 'archived' : ''}" style="${e.archived ? 'opacity:.45' : ''}">
        <div class="avatar-ico">${icon('dumbbell')}${e.twist ? '<span class="plate-flag"></span>' : ''}</div>
        <div class="grow">
          <div class="title">${esc(e.name)} ${e.archived ? '<span class="tag">архив</span>' : ''}</div>
          <div class="sub">${esc(e.equipment)} · шаг ${e.step} кг${e.twist ? ' · Twist' : ''}${e.counterweight ? ' · противовес (меньше = тяжелее)' : ''}${e.settingsLabels?.length ? ' · ' + esc(e.settingsLabels.join(', ')) : ''}${counts.get(e.id) ? ` · подходов: ${counts.get(e.id)}` : ''}</div>
        </div>
        <button class="icon-btn" data-edit="${e.id}">${icon('pencil', 16)}</button>
      </div>`);
      item.addEventListener('click', ev => { if (ev.target.closest('[data-edit]')) editSheet(e, main); });
      host.appendChild(item);
    }
    if (!shown) host.appendChild(el(`<div class="empty">${icon('search', 22)}<div style="margin-top:8px">Ничего не найдено</div></div>`));
  }
  drawList();
  $('#ex-add', main).addEventListener('click', () => editSheet(null, main));
  if (editId) {
    const e = await db.exercises.get(editId);
    if (e) editSheet(e, main);
  }
}

function editSheet(e, main) {
  const isNew = !e;
  const v = e || { name: '', aliases: '', muscleGroup: MUSCLES[0], equipment: EQUIPMENT[0], twist: false, counterweight: false, step: 5, settingsLabels: [] };
  const form = el(`<div>
    <div class="field"><label>Название</label><input type="text" id="f-name" value="${esc(v.name)}" placeholder="Напр. Chest press"></div>
    <div class="field"><label>Псевдонимы для поиска (через запятую)</label><input type="text" id="f-aliases" value="${esc(v.aliases || '')}" placeholder="жим, грудь…"></div>
    <div class="field-row">
      <div class="field"><label>Группа мышц</label><select id="f-muscle">${MUSCLES.map(m => `<option ${v.muscleGroup === m ? 'selected' : ''}>${m}</option>`).join('')}</select></div>
      <div class="field"><label>Оборудование</label><select id="f-eq">${EQUIPMENT.map(m => `<option ${v.equipment === m ? 'selected' : ''}>${m}</option>`).join('')}</select></div>
    </div>

    <div class="small muted" style="margin:16px 0 10px;font-weight:600">Как вводить вес на этом тренажёре</div>
    <div class="field-row">
      <div class="field"><label>Шаг веса, кг</label><input type="number" id="f-step" value="${v.step}" step="0.5" min="0.5"></div>
      <div class="field" style="justify-content:flex-end">
        <label>Ручка Twist Select</label>
        <label style="display:flex;align-items:center;gap:8px;background:var(--card2);border:1px solid var(--line);border-radius:10px;padding:10px 12px;cursor:pointer">
          <input type="checkbox" id="f-twist" ${v.twist ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--accent)"> есть (Cybex 0/5/10/15)
        </label>
      </div>
    </div>
    <div class="hint" style="margin:-4px 0 12px">«Шаг» — на сколько меняют кнопки −/+ у веса (плита стека или 2,5 кг у гантелей). «Twist» включает помощник «плита + ручка → кг» при записи тренировки.</div>

    <div class="field-row">
      <div class="field" style="justify-content:flex-end">
        <label>Противовес (гравитрон)</label>
        <label style="display:flex;align-items:center;gap:8px;background:var(--card2);border:1px solid var(--line);border-radius:10px;padding:10px 12px;cursor:pointer">
          <input type="checkbox" id="f-cw" ${v.counterweight ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--accent)"> меньше вес = тяжелее
        </label>
      </div>
    </div>
    <div class="hint" style="margin:-4px 0 12px">Для тренажёров, где вес помогает вам (подтягивания/отжимания с противовесом): рекорд ставится за меньший выбранный вес, e1RM не считается.</div>

    <div class="field"><label>Что настраивать на тренажёре (через запятую)</label>
      <input type="text" id="f-settings" value="${esc((v.settingsLabels || []).join(', '))}" placeholder="Сиденье, Дуга…"></div>
    <div class="hint" style="margin:-4px 0 12px">Каждая настройка станет полем в тренировке и будет сохраняться с подходом — чтобы каждый раз ставить то же сиденье.</div>

    <div class="btn-row mt">
      <button class="btn ghost" id="f-cancel">Отмена</button>
      <button class="btn primary" id="f-save">${isNew ? 'Добавить' : 'Сохранить'}</button>
    </div>
    ${!isNew ? `<div class="divider"></div><button class="btn danger" id="f-del" style="width:100%">Удалить / в архив</button>` : ''}
  </div>`);
  const sheet = openSheet(isNew ? 'Новое упражнение' : 'Изменить упражнение', form);
  form.querySelector('#f-cancel').addEventListener('click', () => sheet.close());
  form.querySelector('#f-save').addEventListener('click', async () => {
    const name = form.querySelector('#f-name').value.trim();
    if (!name) { toast('Укажите название', 'warn'); return; }
    const val = {
      name,
      aliases: form.querySelector('#f-aliases').value.trim(),
      muscleGroup: form.querySelector('#f-muscle').value,
      equipment: form.querySelector('#f-eq').value,
      twist: form.querySelector('#f-twist').checked,
      counterweight: form.querySelector('#f-cw').checked,
      step: +form.querySelector('#f-step').value || 5,
      settingsLabels: form.querySelector('#f-settings').value.split(',').map(s => s.trim()).filter(Boolean),
      archived: false,
    };
    if (isNew) {
      val.sortOrder = 100 + (await db.exercises.count());
      await db.exercises.add(val);
      toast('Упражнение добавлено', 'ok');
    } else {
      await db.exercises.update(e.id, val);
      toast('Сохранено', 'ok');
    }
    sheet.close();
    render(main);
  });
  const delBtn = form.querySelector('#f-del');
  if (delBtn) delBtn.addEventListener('click', async () => {
    const has = (await db.sets.where('exerciseId').equals(e.id).count()) > 0;
    const msg = has
      ? `У «${e.name}» есть история подходов. Архивировать? (записи останутся, упражнение скроется из выбора)`
      : `Удалить «${e.name}?»`;
    if (!(await confirmDialog(msg, has ? 'Архивировать' : 'Удалить'))) return;
    if (has) await db.exercises.update(e.id, { archived: true });
    else await db.exercises.delete(e.id);
    sheet.close();
    toast(has ? 'Упражнение в архиве' : 'Удалено');
    render(main);
  });
}
