// ============ Настройки: тема, таймер отдыха, Twist Select, установка PWA ============
import { getSettings, saveSettings } from '../db.js';
import { $, $$, toast, el } from '../util.js';
import { canInstall, promptInstall } from '../app.js';

export async function render(main) {
  const s = await getSettings();
  main.innerHTML = `
    <div class="card" id="install-card" style="display:none">
      <div class="card-title"><h3>📲 Установка</h3></div>
      <div class="hint" style="margin-bottom:10px">Установите приложение на главный экран — оно будет работать офлайн, как обычное.</div>
      <button class="btn primary lg" id="install-btn" style="width:100%">Установить приложение</button>
    </div>
    <div class="card">
      <div class="card-title"><h3>🎨 Тема</h3></div>
      <div class="seg" id="theme-seg">
        ${['dark', 'light', 'system'].map(t => `<button data-t="${t}" class="${s.theme === t ? 'active' : ''}">${t === 'dark' ? 'Тёмная' : t === 'light' ? 'Светлая' : 'Как в системе'}</button>`).join('')}
      </div>
    </div>

    <div class="card">
      <div class="card-title"><h3>⏱ Таймер отдыха</h3></div>
      <div class="field-row">
        <div class="field"><label>Длительность, сек</label>
          <select id="rest-sec">${[45, 60, 90, 120, 180].map(v => `<option value="${v}" ${s.restSec === v ? 'selected' : ''}>${v} с</option>`).join('')}</select>
        </div>
        <div class="field" style="justify-content:flex-end">
          <label>Автозапуск после подхода</label>
          <label style="display:flex;align-items:center;gap:8px;background:var(--card2);border:1px solid var(--line);border-radius:10px;padding:10px 12px;cursor:pointer">
            <input type="checkbox" id="rest-auto" ${s.restAuto ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--accent)"> включать автоматически
          </label>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-title"><h3>🔧 Twist Select (Cybex)</h3></div>
      <div class="hint" style="margin-bottom:10px">${s.twistInfo}</div>
      <div class="field-row">
        ${[0, 5, 10, 15].map(p => `<div class="field"><label>Позиция ${p} → кг</label>
          <input type="number" step="0.05" data-twist="${p}" value="${s.twistMap[p]}"></div>`).join('')}
      </div>
      <div class="hint">Значения по умолчанию — фунтовая калибровка Cybex. Если в вашем зале стек в кг и ручка честно добавляет 5/10/15 кг — просто впишите 0 / 5 / 10 / 15.</div>
    </div>

    <div class="card">
      <div class="card-title"><h3>📅 Начало недели</h3></div>
      <div class="seg" id="week-seg">
        <button data-w="1" class="${s.weekStart === 1 ? 'active' : ''}">Понедельник</button>
        <button data-w="0" class="${s.weekStart === 0 ? 'active' : ''}">Воскресенье</button>
      </div>
    </div>

    <div class="card">
      <div class="card-title"><h3>ℹ️ О приложении</h3></div>
      <div class="hint">Фитнес-дневник · PWA · все данные хранятся локально в вашем браузере/телефоне и никуда не отправляются.<br><br>
      Не забывайте делать бэкап (Ещё → Экспорт и бэкап) — при удалении данных сайта браузером история пропадает.<br><br>
      e1RM считается по формуле Эпли: вес × (1 + повторы / 30).</div>
    </div>
  `;

  if (canInstall()) {
    $('#install-card', main).style.display = '';
    $('#install-btn', main).addEventListener('click', async () => {
      const ok = await promptInstall();
      if (ok) { toast('Установлено ✓', 'ok'); $('#install-card', main).style.display = 'none'; }
    });
  }

  $('#theme-seg', main).addEventListener('click', async e => {
    const b = e.target.closest('[data-t]'); if (!b) return;
    await saveSettings({ theme: b.dataset.t });
    document.documentElement.dataset.theme = b.dataset.t === 'system'
      ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : b.dataset.t;
    $$('#theme-seg button', main).forEach(x => x.classList.toggle('active', x === b));
  });
  $('#rest-sec', main).addEventListener('change', async e => { await saveSettings({ restSec: +e.target.value }); toast('Сохранено ✓', 'ok'); });
  $('#rest-auto', main).addEventListener('change', async e => { await saveSettings({ restAuto: e.target.checked }); });
  $$('[data-twist]', main).forEach(inp => inp.addEventListener('change', async () => {
    const map = { ...(await getSettings()).twistMap };
    map[inp.dataset.twist] = +inp.value || 0;
    await saveSettings({ twistMap: map });
    toast('Карта Twist обновлена ✓', 'ok');
  }));
  $('#week-seg', main).addEventListener('click', async e => {
    const b = e.target.closest('[data-w]'); if (!b) return;
    await saveSettings({ weekStart: +b.dataset.w });
    $$('#week-seg button', main).forEach(x => x.classList.toggle('active', x === b));
  });
}
