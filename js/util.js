// ============ Утилиты: даты, формат, UI-хелперы ============

export const pad2 = n => String(n).padStart(2, '0');
export const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};
export function addDaysStr(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + n);
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
}
export const ruDate = (dateStr, opts = {}) =>
  new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', weekday: opts.weekday ? 'short' : undefined, year: opts.year ? 'numeric' : undefined }).format(new Date(dateStr + 'T12:00:00'));
export function ruFull(dateStr) {
  const d = new Date(dateStr + 'T12:00:00');
  const today = todayStr();
  if (dateStr === today) return 'Сегодня';
  if (dateStr === addDaysStr(today, -1)) return 'Вчера';
  if (dateStr === addDaysStr(today, 1)) return 'Завтра';
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }).format(d);
}
export function weekDates(dateStr, weekStart = 1) {
  const d = new Date(dateStr + 'T12:00:00');
  let dow = d.getDay(); // 0=вс
  dow = (dow - weekStart + 7) % 7;
  const monday = addDaysStr(dateStr, -dow);
  return Array.from({ length: 7 }, (_, i) => addDaysStr(monday, i));
}
export const WD_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

export const round1 = x => Math.round(x * 10) / 10;
export const fmtNum = (x, dec = 1) => (x == null || isNaN(x)) ? '—' : String(round1(+x)).replace('.', ',');
export const fmtInt = x => (x == null || isNaN(x)) ? '—' : Math.round(x).toLocaleString('ru-RU');
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function vibrate(pattern) {
  if (navigator.vibrate) { try { navigator.vibrate(pattern); } catch {} }
}

// ---- Тосты ----
export function toast(msg, type = '') {
  let host = $('#toasts');
  if (!host) { host = el('<div id="toasts"></div>'); document.body.appendChild(host); }
  const t = el(`<div class="toast ${type}">${msg}</div>`);
  host.appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .3s'; }, 2200);
  setTimeout(() => t.remove(), 2600);
}

// ---- Шторка ----
const sheetStack = []; // открытые шторки — для кнопки «Назад» в Android

export function closeTopSheet() {
  const top = sheetStack[sheetStack.length - 1];
  if (!top) return false;
  top();
  return true;
}

export function openSheet(title, contentEl) {
  const backdrop = el(`<div class="sheet-backdrop"><div class="sheet"><div class="sheet-grab"></div><h3>${esc(title)}</h3></div></div>`);
  const sheet = $('.sheet', backdrop);
  if (typeof contentEl === 'string') sheet.insertAdjacentHTML('beforeend', contentEl);
  else sheet.appendChild(contentEl);
  document.body.appendChild(backdrop);
  const close = () => {
    backdrop.remove();
    document.removeEventListener('keydown', onKey);
    const i = sheetStack.indexOf(close);
    if (i >= 0) sheetStack.splice(i, 1);
  };
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  backdrop.addEventListener('click', e => { if (e.target === backdrop) close(); });
  sheetStack.push(close);

  // клавиатура телефона не должна закрывать активное поле
  sheet.addEventListener('focusin', e => {
    if (e.target.matches('input, textarea, select')) {
      setTimeout(() => e.target.scrollIntoView({ block: 'center', behavior: 'smooth' }), 250);
    }
  });
  if (window.visualViewport) {
    const vv = window.visualViewport;
    const onVv = () => {
      const act = document.activeElement;
      if (document.body.contains(backdrop) && backdrop.contains(act) && act.matches?.('input, textarea')) {
        act.scrollIntoView({ block: 'center' });
      }
    };
    vv.addEventListener('resize', onVv);
    const mo = new MutationObserver(() => { if (!document.body.contains(backdrop)) { vv.removeEventListener('resize', onVv); mo.disconnect(); } });
    mo.observe(document.body, { childList: true });
  }

  return { close, sheet };
}

export function confirmDialog(message, okLabel = 'Удалить') {
  return new Promise(resolve => {
    const box = el(`<div class="sheet-backdrop"><div class="sheet" style="max-width:420px;border-radius:20px;margin:14px">
      <h3 style="font-size:15.5px;white-space:normal">${esc(message).replace(/\n/g, '<br>')}</h3>
      <div class="btn-row">
        <button class="btn ghost" data-a="no">Отмена</button>
        <button class="btn danger" data-a="yes">${esc(okLabel)}</button>
      </div>
    </div></div>`);
    document.body.appendChild(box);
    const done = v => { box.remove(); resolve(v); };
    box.addEventListener('click', e => {
      if (e.target === box) done(false);
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'yes') done(true);
      if (a === 'no') done(false);
    });
  });
}

// ---- SVG-кольцо прогресса ----
export function ringSVG(pct, size = 108, stroke = 10, color = 'var(--kcal)') {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const off = c * (1 - Math.max(0, Math.min(1, pct)));
  return `<div class="ring" style="width:${size}px;height:${size}px">
    <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--card2)" stroke-width="${stroke}"/>
      <circle class="ring-c" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}"
        stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${off}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    </svg>
    <div class="ring-label"></div>
  </div>`;
}

// ---- Степпер ----
// onInput(value) вызывается при каждом изменении; step может быть дробным
export function stepperHTML(id, value, { step = 1, unit = '', min = 0, max = 999999, dec = 1, w = '' } = {}) {
  return `<div class="stepper" data-step="${step}" data-min="${min}" data-max="${max}" data-dec="${dec}" id="${id}" ${w ? `style="${w}"` : ''}>
    <button class="st-btn" data-d="-1" type="button">−</button>
    <input class="st-val" type="text" inputmode="decimal" value="${value ?? ''}" placeholder="0">
    ${unit ? `<span class="st-unit" style="padding-right:10px">${unit}</span>` : ''}
    <button class="st-btn" data-d="1" type="button">+</button>
  </div>`;
}
export function bindStepper(root, id, onInput) {
  const box = root.querySelector('#' + id);
  if (!box) return () => 0;
  const step = parseFloat(box.dataset.step) || 1;
  const min = parseFloat(box.dataset.min) || 0;
  const max = parseFloat(box.dataset.max);
  const dec = parseInt(box.dataset.dec ?? '1');
  const input = box.querySelector('.st-val');
  const get = () => { const v = parseFloat(String(input.value).replace(',', '.')); return isNaN(v) ? null : v; };
  const set = v => {
    if (v == null) { input.value = ''; onInput(null); return; }
    v = Math.max(min, Math.min(max ?? 1e9, v));
    input.value = dec === 0 ? String(Math.round(v)) : String(round1(v)).replace('.', ',');
    onInput(round1(v));
  };
  box.addEventListener('click', e => {
    const b = e.target.closest('.st-btn');
    if (!b) return;
    const cur = get() ?? 0;
    set(round1(cur + step * parseFloat(b.dataset.d)));
    vibrate(8);
  });
  input.addEventListener('input', () => onInput(get()));
  input.addEventListener('blur', () => { const v = get(); if (v != null) set(v); });
  return get;
}

// ---- Скачивание файла ----
// В браузере: обычное скачивание. В Android-приложении (Capacitor): во временное
// хранилище + системное «Поделиться/Сохранить».
export async function downloadBlob(blob, filename) {
  const cap = window.Capacitor;
  if (cap?.isNativePlatform?.()) {
    const { Filesystem, Directory, Share } = cap.Plugins;
    const base64 = await blobToBase64(blob);
    const res = await Filesystem.writeFile({ path: filename, data: base64, directory: Directory.Cache });
    await Share.share({ title: filename, url: res.uri, dialogTitle: 'Сохранить или отправить файл' });
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = el(`<a href="${url}" download="${filename}"></a>`);
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 4000);
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

// Нативная платформа (Android-приложение)?
export const isNative = () => !!window.Capacitor?.isNativePlatform?.();
