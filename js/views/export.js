// ============ Экспорт Excel за период + бэкап/восстановление JSON ============
import { db, exportDump, importDump } from '../db.js';
import { el, $, $$, toast, confirmDialog, downloadBlob, todayStr, addDaysStr, ruDate } from '../util.js';
import { buildAndDownload } from '../excel.js';
import { icon } from '../icons.js';

let preset = '30';

export async function render(main) {
  const today = todayStr();
  main.innerHTML = `
    <div class="card">
      <div class="card-title"><h3>Excel-отчёт</h3></div>
      <div class="chip-row" style="margin-bottom:12px">
        ${[['7', 'Неделя'], ['30', 'Месяц'], ['90', '3 месяца'], ['365', 'Год'], ['all', 'Всё время'], ['custom', 'Свой период']].map(([v, l]) =>
          `<button class="chip ${preset === v ? 'active' : ''}" data-p="${v}">${l}</button>`).join('')}
      </div>
      <div class="range-grid" id="rg" style="${preset === 'custom' ? '' : 'display:none'}">
        <div class="field"><label>С даты</label><input type="date" id="x-from" value="${addDaysStr(today, -30)}"></div>
        <div class="field"><label>По дату</label><input type="date" id="x-to" value="${today}"></div>
      </div>
      <div class="hint" id="x-preview" style="margin-bottom:12px"></div>
      <button class="btn primary lg" id="x-go" style="width:100%">${icon('download', 16)} Скачать Excel</button>
      <div class="hint mt">6 листов: Сводка (дни vs цели), Тренировки (по подходам, с PR), Прогресс упражнений, Питание, Замеры и вес, Справочники. Подходит для анализа врачом.</div>
    </div>

    <div class="card">
      <div class="card-title"><h3>Бэкап данных</h3></div>
      <div class="hint" style="margin-bottom:10px">Полная копия всех данных (тренировки, еда, вес, каталоги, настройки) в одном JSON-файле. Данные живут только в этом браузере — делайте бэкап раз в неделю–две.</div>
      <div class="btn-row">
        <button class="btn" id="b-out">${icon('download', 15)} Скачать бэкап</button>
        <button class="btn ghost" id="b-in">${icon('upload', 15)} Восстановить из файла</button>
      </div>
      <input type="file" id="b-file" accept=".json,application/json" style="display:none">
    </div>
  `;

  const range = () => {
    if (preset === 'custom') {
      return [$('#x-from', main).value || null, $('#x-to', main).value || null];
    }
    if (preset === 'all') return [null, null];
    const days = +preset;
    return [addDaysStr(today, -(days - 1)), today];
  };

  const preview = async () => {
    const [f, t] = range();
    const [dl, fe, ss] = await Promise.all([db.dayLogs.toArray(), db.foodEntries.toArray(), db.sets.toArray()]);
    const inR = d => (!f || d >= f) && (!t || d <= t);
    const nD = new Set([...dl.filter(r => inR(r.date) && (r.bodyWeight != null || r.steps != null)).map(r => r.date),
      ...fe.filter(e => inR(e.date)).map(e => e.date), ...ss.filter(s => inR(s.date)).map(s => s.date)]).size;
    $('#x-preview', main).textContent =
      `${f ? ruDate(f) : 'начало'} — ${t ? ruDate(t) : 'сейчас'}: ${nD} дней с данными, ${fe.filter(e => inR(e.date)).length} записей еды, ${ss.filter(s => inR(s.date)).length} подходов`;
  };
  preview();
  main.addEventListener('click', async e => {
    const p = e.target.closest('[data-p]')?.dataset.p;
    if (p) {
      preset = p;
      $$('.chip[data-p]', main).forEach(c => c.classList.toggle('active', c.dataset.p === p));
      $('#rg', main).style.display = p === 'custom' ? '' : 'none';
      preview();
      return;
    }
    if (e.target.closest('#x-go')) {
      const btn = $('#x-go', main);
      const [f, t] = range();
      if (f && t && f > t) { toast('Дата «с» позже даты «по» — проверьте период', 'warn'); return; }
      btn.disabled = true; btn.textContent = 'Готовлю файл…';
      try {
        const { blob, name } = await buildAndDownload(f, t);
        downloadBlob(blob, name);
        toast('Excel готов', 'ok');
      } catch (err) { console.error(err); toast('Ошибка выгрузки: ' + err.message, 'warn'); }
      btn.disabled = false; btn.innerHTML = `${icon('download', 16)} Скачать Excel`;
    }
    if (e.target.closest('#b-out')) {
      const dump = await exportDump();
      const name = `fitness-backup_${todayStr()}.json`;
      downloadBlob(new Blob([JSON.stringify(dump, null, 1)], { type: 'application/json' }), name);
      toast('Бэкап скачан', 'ok');
    }
    if (e.target.closest('#b-in')) $('#b-file', main).click();
  }, { once: true });
  $('#x-from', main)?.addEventListener('change', preview);
  $('#x-to', main)?.addEventListener('change', preview);
  $('#b-file', main).addEventListener('change', async ev => {
    const file = ev.target.files[0];
    if (!file) return;
    try {
      const dump = JSON.parse(await file.text());
      const nSets = dump.sets?.length || 0, nFood = dump.foodEntries?.length || 0, nDays = dump.dayLogs?.length || 0;
      if (!(await confirmDialog(`Восстановить бэкап от ${new Date(dump.meta?.exportedAt || Date.now()).toLocaleString('ru-RU')}?\nВ бэкапе: ${nSets} подходов, ${nFood} записей еды, ${nDays} дней.\nВнимание: ВСЕ текущие данные (включая записанные после этого бэкапа) будут полностью заменены и не сохранятся нигде.`, 'Заменить всё'))) return;
      await importDump(dump);
      toast('Данные восстановлены', 'ok');
      setTimeout(() => location.reload(), 800);
    } catch (err) {
      console.error(err);
      toast('Не удалось прочитать файл: ' + err.message, 'warn');
    }
    ev.target.value = '';
  });
}
