// ============ Цели и лимиты: КБЖУ, шаги, целевой вес (с историей) ============
import { db, goalFor, goalsHistory, DEFAULT_GOAL } from '../db.js';
import { $, $$, todayStr, ruDate, fmtInt, fmtNum, toast, confirmDialog } from '../util.js';
import { icon } from '../icons.js';

export async function render(main) {
  const today = todayStr();
  const cur = await goalFor(today);
  const hist = await goalsHistory();

  main.innerHTML = `
    <div class="card">
      <div class="card-title"><h3>Действуют сейчас</h3><span class="val small muted">с ${cur.from ? ruDate(cur.from) : 'начала'}</span></div>
      <div class="field-row">
        <div class="field"><label>Калории, ккал/день</label><input type="number" id="g-kcal" value="${cur.kcal ?? ''}"></div>
        <div class="field"><label>Белки, г</label><input type="number" id="g-p" value="${cur.protein ?? ''}"></div>
      </div>
      <div class="field-row">
        <div class="field"><label>Жиры, г</label><input type="number" id="g-f" value="${cur.fat ?? ''}"></div>
        <div class="field"><label>Углеводы, г</label><input type="number" id="g-c" value="${cur.carbs ?? ''}"></div>
      </div>
      <div class="field-row">
        <div class="field"><label>Цель шагов/день</label><input type="number" id="g-steps" value="${cur.steps ?? ''}" step="500"></div>
        <div class="field"><label>Целевой вес, кг</label><input type="number" id="g-weight" value="${cur.targetWeight ?? ''}" step="0.5" placeholder="—"></div>
      </div>
      <div class="field"><label>Применять с даты</label><input type="date" id="g-from" value="${today}"></div>
      <button class="btn primary lg" id="g-save" style="width:100%">Сохранить цель</button>
      <div class="hint mt">История целей сохраняется — в Excel-выгрузке каждый день сравнивается с целью, действовавшей на эту дату.</div>
    </div>

    <div class="card">
      <div class="card-title"><h3>История целей</h3></div>
      ${hist.length ? `<div class="table-wrap"><table class="hist">
        <tr><th>Действует с</th><th>Ккал</th><th>Б</th><th>Ж</th><th>У</th><th>Шаги</th><th></th></tr>
        ${hist.map(g => `<tr>
          <td>${ruDate(g.from)}${g.id === cur.id ? ' <span class="tag">сейчас</span>' : ''}</td>
          <td>${fmtInt(g.kcal)}</td><td>${fmtNum(g.protein, 0)}</td><td>${fmtNum(g.fat, 0)}</td><td>${fmtNum(g.carbs, 0)}</td>
          <td>${fmtInt(g.steps)}</td>
          <td><button class="icon-btn" data-del="${g.id}" title="Удалить" style="width:32px;height:32px">${icon('trash', 15)}</button></td>
        </tr>`).join('')}
      </table></div>` : '<div class="empty small">Пока только значения по умолчанию</div>'}
    </div>
  `;

  $('#g-save', main).addEventListener('click', async () => {
    const from = $('#g-from', main).value || today;
    const val = {
      from,
      kcal: +$('#g-kcal', main).value || DEFAULT_GOAL.kcal,
      protein: +$('#g-p', main).value || DEFAULT_GOAL.protein,
      fat: +$('#g-f', main).value || DEFAULT_GOAL.fat,
      carbs: +$('#g-c', main).value || DEFAULT_GOAL.carbs,
      steps: +$('#g-steps', main).value || DEFAULT_GOAL.steps,
      targetWeight: +$('#g-weight', main).value || null,
    };
    const same = await db.goals.where('from').equals(from).first();
    if (same) await db.goals.update(same.id, val);
    else await db.goals.add(val);
    toast('Цель сохранена', 'ok');
    render(main);
  });
  main.addEventListener('click', async e => {
    const del = e.target.closest('[data-del]')?.dataset.del;
    if (del && await confirmDialog('Удалить эту цель из истории?')) {
      await db.goals.delete(+del);
      render(main);
    }
  }, { once: true });
}
