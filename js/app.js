// ============ Оболочка приложения: роутер, тема, таймер отдыха, установка PWA ============
import { ensureSeeds, getSettings, saveSettings } from './db.js';
import { el, $, $$, todayStr, vibrate, isNative, closeTopSheet } from './util.js';
import { icon } from './icons.js';
import * as dashboard from './views/dashboard.js';
import * as nutrition from './views/nutrition.js';
import * as workout from './views/workout.js';
import * as workoutsList from './views/workouts-list.js';
import * as progress from './views/progress.js';
import * as daylog from './views/daylog.js';
import * as goals from './views/goals.js';
import * as exercises from './views/exercises.js';
import * as exportView from './views/export.js';
import * as settingsView from './views/settings.js';

const routes = [
  { hash: /^#\/(today)?$/, title: () => 'Сегодня', view: dashboard, tab: 'today' },
  { hash: /^#\/food$/, title: () => 'Питание', view: nutrition, tab: 'food' },
  { hash: /^#\/workout(\?.*)?$/, title: () => 'Тренировка', view: workout, tab: 'gym' },
  { hash: /^#\/workouts$/, title: () => 'Тренировки', view: workoutsList, tab: 'gym' },
  { hash: /^#\/progress$/, title: () => 'Прогресс', view: progress, tab: 'progress' },
  { hash: /^#\/more$/, title: () => 'Ещё', view: moreMenu, tab: 'more' },
  { hash: /^#\/more\/day(\?.*)?$/, title: () => 'Дневник дня', view: daylog, tab: 'more' },
  { hash: /^#\/more\/goals$/, title: () => 'Цели и лимиты', view: goals, tab: 'more' },
  { hash: /^#\/more\/exercises(\?.*)?$/, title: () => 'Упражнения', view: exercises, tab: 'more' },
  { hash: /^#\/more\/export$/, title: () => 'Экспорт и бэкап', view: exportView, tab: 'more' },
  { hash: /^#\/more\/settings$/, title: () => 'Настройки', view: settingsView, tab: 'more' },
];

const ICONS = {
  today: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h5v-6h4v6h5V9.5"/></svg>',
  food: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3v6M5 3v4a2 2 0 0 0 4 0V3M7 9v12"/><path d="M17.5 3c-2.5 4-2.5 8 .5 9.5V21"/></svg>',
  gym: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 9v6M6 7v10M18 7v10M21 9v6M6 12h12"/></svg>',
  progress: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V4"/><path d="M4 20h16"/><path d="M7 15l4-5 3 3 5-7"/></svg>',
  more: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
};
const TABS = [
  { tab: 'today', label: 'Сегодня', hash: '#/today' },
  { tab: 'food', label: 'Еда', hash: '#/food' },
  { tab: 'gym', label: 'Зал', hash: '#/workout' },
  { tab: 'progress', label: 'Прогресс', hash: '#/progress' },
  { tab: 'more', label: 'Ещё', hash: '#/more' },
];

let currentChartCleanups = [];
export function registerCleanup(fn) { if (fn) currentChartCleanups.push(fn); }

function moreMenu(container) {
  const items = [
    { hash: '#/more/day', ico: 'scale', name: 'Дневник дня', sub: 'Вес, шаги, замеры, заметки' },
    { hash: '#/more/goals', ico: 'today', name: 'Цели и лимиты', sub: 'КБЖУ, цель шагов, целевой вес' },
    { hash: '#/more/exercises', ico: 'dumbbell', name: 'Упражнения', sub: 'Каталог, тренажёры, настройки' },
    { hash: '#/more/export', ico: 'table', name: 'Экспорт и бэкап', sub: 'Excel за период, бэкап JSON' },
    { hash: '#/more/settings', ico: 'settings', name: 'Настройки', sub: 'Тема, таймер отдыха, Twist Select' },
    { hash: '#/workouts', ico: 'book', name: 'История тренировок', sub: 'Все тренировки списком' },
  ];
  container.innerHTML = `
    <div class="card settings-links">
      ${items.map(i => `<a class="list-item" href="${i.hash}">
        <div class="avatar-ico">${icon(i.ico)}</div>
        <div class="grow"><div class="title">${i.name}</div><div class="sub">${i.sub}</div></div>
        <span class="muted">›</span>
      </a>`).join('')}
    </div>`;
}

function applyTheme(theme) {
  const sys = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  const t = theme === 'system' ? sys : theme;
  document.documentElement.dataset.theme = t;
  // статус-бар Android-приложения под цвет темы
  if (isNative()) {
    try {
      const { StatusBar, Style } = window.Capacitor.Plugins;
      StatusBar.setStyle({ style: t === 'dark' ? Style.Dark : Style.Light });
      StatusBar.setBackgroundColor({ color: t === 'dark' ? '#141415' : '#f7f4ee' });
    } catch {}
  }
}

let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferredPrompt = e;
  document.dispatchEvent(new CustomEvent('can-install'));
});
export function canInstall() { return !!deferredPrompt; }
export async function promptInstall() {
  if (!deferredPrompt) return false;
  deferredPrompt.prompt();
  const r = await deferredPrompt.userChoice;
  deferredPrompt = null;
  return r.outcome === 'accepted';
}

// ---- Таймер отдыха ----
const restTimer = {
  t: null, endAt: 0, done: false, timerId: null, onDone: null,
  start(sec) {
    this.stop(true);
    this.endAt = Date.now() + sec * 1000;
    this.done = false;
    this.render();
    this.timerId = setInterval(() => this.tick(), 250);
  },
  add(sec) { this.endAt += sec * 1000; this.done = false; this.render(); },
  tick() {
    const left = this.endAt - Date.now();
    if (left <= 0 && !this.done) {
      this.done = true;
      this.render();
      vibrate([300, 150, 300, 150, 500]);
      this.beep();
      if (this.onDone) this.onDone();
      setTimeout(() => this.stop(), 6000);
    } else this.render();
  },
  beep() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      [0, .35, .7].forEach(t => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.connect(g); g.connect(ctx.destination);
        o.frequency.value = 880; g.gain.setValueAtTime(.18, ctx.currentTime + t);
        g.gain.exponentialRampToValueAtTime(.001, ctx.currentTime + t + .25);
        o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + .26);
      });
    } catch {}
  },
  render() {
    this.t?.remove();
    const left = Math.max(0, Math.ceil((this.endAt - Date.now()) / 1000));
    const mm = Math.floor(left / 60), ss = String(left % 60).padStart(2, '0');
    this.t = el(`<div class="rest-timer ${this.done ? 'done' : ''}">
      <span>${icon('timer', 14)} ${mm}:${ss}</span>
      <button data-a="add">+30 с</button>
      <button data-a="stop">${icon('x', 12)}</button>
    </div>`);
    this.t.addEventListener('click', async e => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'add') this.add(30);
      if (a === 'stop') this.stop();
    });
    document.body.appendChild(this.t);
  },
  stop(silent) {
    clearInterval(this.timerId);
    this.timerId = null;
    this.t?.remove(); this.t = null;
  },
};
export { restTimer };

// ---- Роутер ----
async function route() {
  const hash = location.hash || '#/today';
  const r = routes.find(r => r.hash.test(hash)) || routes[0];
  currentChartCleanups.forEach(fn => { try { fn(); } catch {} });
  currentChartCleanups = [];

  const app = $('#app');
  if (!app.querySelector('.appbar')) {
    app.innerHTML = `
      <header class="appbar">
        <h1></h1>
        <button class="icon-btn" data-go="settings" title="Настройки">${icon('settings', 20)}</button>
      </header>
      <main></main>
      <nav class="tabbar">
        ${TABS.map(t => `<button class="tab" data-tab="${t.tab}" data-hash="${t.hash}">${ICONS[t.tab]}<span>${t.label}</span></button>`).join('')}
      </nav>`;
    app.querySelector('[data-go="settings"]').addEventListener('click', () => location.hash = '#/more/settings');
    app.querySelector('.tabbar').addEventListener('click', e => {
      const b = e.target.closest('.tab');
      if (b) location.hash = b.dataset.hash;
    });
  }
  app.querySelector('.appbar h1').textContent = r.title();
  $$('.tab', app).forEach(t => t.classList.toggle('active', t.dataset.tab === r.tab));
  const main = app.querySelector('main');
  main.scrollTop = 0;
  window.scrollTo(0, 0);
  const viewFn = typeof r.view === 'function' ? r.view : r.view.render;
  await viewFn(main, hash);
}

// ---- Старт ----
(async function boot() {
  await ensureSeeds();
  // защитить данные от автоочистки браузером при нехватке места
  try { if (navigator.storage?.persist) await navigator.storage.persist(); } catch {}
  const s = await getSettings();
  applyTheme(s.theme);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    getSettings().then(cur => { if (cur.theme === 'system') applyTheme('system'); });
  });
  window.addEventListener('hashchange', route);
  if (!location.hash) location.hash = '#/today';
  await route();
  // Android: кнопка «Назад» — сначала закрыть шторку, потом таймер, потом на «Сегодня», затем выход
  if (isNative()) {
    try {
      const { App } = window.Capacitor.Plugins;
      App.addListener('backButton', () => {
        if (closeTopSheet()) return;
        if (restTimer.t) { restTimer.stop(); return; }
        if (location.hash !== '#/today' && location.hash !== '' && location.hash !== '#/') {
          location.hash = '#/today';
        } else {
          App.exitApp();
        }
      });
    } catch {}
  }
  if (!isNative() && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    try {
      let reloadedBySw = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (reloadedBySw) return;
        reloadedBySw = true;
        location.reload();
      });
      await navigator.serviceWorker.register('./sw.js');
    } catch (e) { console.warn('SW:', e); }
  }
})();
