// ============ База данных (Dexie / IndexedDB) ============
export const db = new Dexie('fitnessTracker');
db.version(1).stores({
  exercises: '++id, sortOrder, muscleGroup, archived',
  workouts:  '++id, date',
  sets:      '++id, workoutId, exerciseId, date',
  foodEntries: '++id, date, meal',
  foodProducts: '++id, name, isFavorite',
  dayLogs:   'date',
  goals:     '++id, from',
  settings:  'key',
});
db.version(2).stores({
  foodEntries: '++id, date, meal, createdAt',
});

// ---- Стартовый каталог упражнений v2: каждое упражнение из списка пользователя отдельно ----
// (всё, что было через «/» — разные упражнения, не склеиваем)
const SEED_EXERCISES = [
  { name: 'Chest press (жим от груди)',        aliases: 'жим грудь',             muscleGroup: 'Грудь',   equipment: 'Тренажёр', twist: true,  step: 5,   settingsLabels: ['Сиденье'], sortOrder: 1 },
  { name: 'Fly (бабочка)',                     aliases: 'сведение грудь',        muscleGroup: 'Грудь',   equipment: 'Тренажёр', twist: true,  step: 5,   settingsLabels: ['Сиденье'], sortOrder: 2 },
  { name: 'Rear delt (задняя дельта)',         aliases: 'разведение задняя',     muscleGroup: 'Плечи',   equipment: 'Тренажёр', twist: true,  step: 5,   settingsLabels: ['Сиденье'], sortOrder: 3 },
  { name: 'Overhead press (жим вверх)',        aliases: 'жим плечи',             muscleGroup: 'Плечи',   equipment: 'Тренажёр', twist: true,  step: 5,   settingsLabels: ['Сиденье'], sortOrder: 4 },
  { name: 'Lateral raise (махи в стороны)',    aliases: 'разведения плечи',      muscleGroup: 'Плечи',   equipment: 'Тренажёр', twist: true,  step: 5,   settingsLabels: ['Сиденье'], sortOrder: 5 },
  { name: 'Махи гантелями на скамье',          aliases: 'lateral гантели наклон', muscleGroup: 'Плечи',  equipment: 'Гантели',  twist: false, step: 2.5, settingsLabels: ['Угол скамьи'], sortOrder: 6 },
  { name: 'Подтягивания с противовесом (гравитрон)', aliases: 'гравитрон chin assist подтягивания', muscleGroup: 'Спина', equipment: 'Тренажёр', twist: false, counterweight: true, step: 5, settingsLabels: [], sortOrder: 7 },
  { name: 'Pulldown (тяга к груди)',           aliases: 'верхний блок к груди',  muscleGroup: 'Спина',   equipment: 'Блок',     twist: true,  step: 5,   settingsLabels: ['Сиденье', 'Валики'], sortOrder: 8 },
  { name: 'Тяга верхнего блока',               aliases: 'за голову обратный',    muscleGroup: 'Спина',   equipment: 'Блок',     twist: true,  step: 5,   settingsLabels: ['Сиденье', 'Валики'], sortOrder: 9 },
  { name: 'Row (тяга)',                        aliases: 'горизонтальный блок гребля', muscleGroup: 'Спина', equipment: 'Блок', twist: true, step: 5, settingsLabels: ['Сиденье', 'Грудная подушка'], sortOrder: 10 },
  { name: 'Back extension (гиперэкстензия)',   aliases: 'разгибание спины',      muscleGroup: 'Спина',   equipment: 'Тренажёр', twist: true,  step: 5,   settingsLabels: [], sortOrder: 11 },
  { name: 'Arm curl (бицепс-тренажёр)',        aliases: 'бицепс машина',         muscleGroup: 'Бицепс',  equipment: 'Тренажёр', twist: true,  step: 5,   settingsLabels: ['Сиденье'], sortOrder: 12 },
  { name: 'Гантели на обе руки',               aliases: 'бицепс гантели',        muscleGroup: 'Бицепс',  equipment: 'Гантели',  twist: false, step: 2.5, settingsLabels: [], sortOrder: 13 },
  { name: 'EZ-гриф (бицепс)',                  aliases: 'бицепс ez изогнутый',   muscleGroup: 'Бицепс',  equipment: 'Гриф',     twist: false, step: 2.5, settingsLabels: [], sortOrder: 14 },
  { name: 'Arm extension (трицепс-блок)',      aliases: 'трицепс блок вниз',     muscleGroup: 'Трицепс', equipment: 'Блок',     twist: true,  step: 5,   settingsLabels: [], sortOrder: 15 },
  { name: 'Triceps press (жим трицепс)',       aliases: 'трицепс тренажёр',      muscleGroup: 'Трицепс', equipment: 'Тренажёр', twist: true,  step: 5,   settingsLabels: [], sortOrder: 16 },
  { name: 'Abdominal (пресс)',                 aliases: 'скручивания',           muscleGroup: 'Пресс',   equipment: 'Тренажёр', twist: true,  step: 5,   settingsLabels: [], sortOrder: 17 },
  { name: 'Torso rotation (повороты корпуса)', aliases: 'повороты туловища',     muscleGroup: 'Пресс',   equipment: 'Тренажёр', twist: true,  step: 5,   settingsLabels: [], sortOrder: 18 },
  { name: 'Leg extension (разгибания ног)',    aliases: 'квадрицепс',            muscleGroup: 'Ноги',    equipment: 'Тренажёр', twist: true,  step: 5,   settingsLabels: ['Сиденье'], sortOrder: 19 },
  { name: 'Seated leg curl (сгибания ног)',    aliases: 'бицепс бедра',          muscleGroup: 'Ноги',    equipment: 'Тренажёр', twist: true,  step: 5,   settingsLabels: ['Сиденье'], sortOrder: 20 },
];

// каталог v1 (до 2026-12-13) — для миграции на v2
const SEED_EXERCISES_V1 = [
  'Chest press (жим от груди)', 'Fly / Rear delt (бабочка)', 'Overhead press (жим вверх)',
  'Lateral raise / махи гантелями', 'Pulldown (подтягивания/пуловер)', 'Row (тяга)',
  'Back extension (гиперэкстензия)', 'Arm curl / гантели на обе руки', 'Arm curl / EZ-гриф',
  'Arm extension / Triceps press', 'Abdominal (пресс)', 'Torso rotation (повороты корпуса)',
  'Leg extension (разгибания ног)', 'Seated leg curl (сгибания ног)',
];

export const MUSCLES = ['Грудь', 'Плечи', 'Спина', 'Бицепс', 'Трицепс', 'Пресс', 'Ноги'];
export const EQUIPMENT = ['Тренажёр', 'Блок', 'Гантели', 'Гриф', 'Вес тела'];
export const MEALS = [
  { key: 'breakfast', name: 'Завтрак' },
  { key: 'lunch', name: 'Обед' },
  { key: 'dinner', name: 'Ужин' },
  { key: 'snack', name: 'Перекус' },
];

export const DEFAULT_SETTINGS = {
  theme: 'dark',            // dark | light | system
  restSec: 90,              // таймер отдыха, сек
  restAuto: true,           // автозапуск при сохранении подхода
  twistMap: { 0: 0, 5: 2.27, 10: 4.54, 15: 6.8 }, // Twist Select Cybex: позиция -> добавка кг
  twistInfo: 'Ручка Twist Select на блочных тренажёрах Cybex (Eagle NX, Prestige, VR3) добавляет 0/5/10/15 фунтов ≈ 0/2,3/4,5/6,8 кг сверх выбранной плиты стека.',
  weekStart: 1,             // 1 = понедельник
  vibrateOn: true,
  onboarded: false,         // подсказка первого запуска показана
};
export const DEFAULT_GOAL = { kcal: 2200, protein: 140, fat: 75, carbs: 220, steps: 10000, targetWeight: null };

export const TWIST_POSITIONS = [0, 5, 10, 15];

let settingsCache = null;

export async function ensureSeeds() {
  const cnt = await db.exercises.count();
  if (cnt === 0) {
    await db.exercises.bulkAdd(SEED_EXERCISES.map(e => ({ ...e, archived: false })));
  } else {
    await migrateSeedsV2();
    await migrateSeedsV3();
  }
  const sCnt = await db.settings.get('app');
  if (!sCnt) await db.settings.put({ key: 'app', ...DEFAULT_SETTINGS, seedV: 3 });
}

// Миграция каталога на v2 (разделение склеенных упражнений):
// старые объединённые записи без истории удаляются, с историей — архивируются,
// новые отдельные упражнения добавляются.
async function migrateSeedsV2() {
  const s = await getSettings();
  if ((s.seedV || 1) >= 2) return;
  const v2Names = new Set(SEED_EXERCISES.map(e => e.name));
  const all = await db.exercises.toArray();
  for (const oldName of SEED_EXERCISES_V1) {
    if (v2Names.has(oldName)) continue; // упражнение осталось в v2 как есть
    const rec = all.find(e => e.name === oldName);
    if (!rec) continue;
    const hasSets = (await db.sets.where('exerciseId').equals(rec.id).count()) > 0;
    if (hasSets) await db.exercises.update(rec.id, { archived: true });
    else await db.exercises.delete(rec.id);
  }
  const names = new Set((await db.exercises.toArray()).map(e => e.name));
  let order = 100;
  for (const e of SEED_EXERCISES) {
    if (!names.has(e.name)) await db.exercises.add({ ...e, archived: false, sortOrder: order++ });
  }
  await saveSettings({ seedV: 2 });
}

// Миграция v3: «Подтягивания в пуловере» — на самом деле гравитрон
// (подтягивания с противовесом: чем меньше выбранный вес, тем тяжелее).
// Переименовываем существующую запись с сохранением истории.
async function migrateSeedsV3() {
  const s = await getSettings();
  if ((s.seedV || 1) >= 3) return;
  const all = await db.exercises.toArray();
  const old = all.find(e => e.name === 'Подтягивания в пуловере');
  if (old) {
    await db.exercises.update(old.id, {
      name: 'Подтягивания с противовесом (гравитрон)',
      aliases: [old.aliases, 'гравитрон chin assist'].filter(Boolean).join(', '),
      counterweight: true,
    });
  } else if (!all.some(e => e.name === 'Подтягивания с противовесом (гравитрон)')) {
    // совсем нет записи (могли удалить) — добавляем заново
    const seed = SEED_EXERCISES.find(e => e.counterweight);
    let order = 100;
    for (const e of all) order = Math.max(order, (e.sortOrder || 0) + 1);
    await db.exercises.add({ ...seed, archived: false, sortOrder: order });
  }
  await saveSettings({ seedV: 3 });
}

export async function getSettings() {
  if (!settingsCache) {
    const row = await db.settings.get('app');
    settingsCache = { ...DEFAULT_SETTINGS, ...(row || {}) };
  }
  return settingsCache;
}
export async function saveSettings(patch) {
  const cur = await getSettings();
  settingsCache = { ...cur, ...patch };
  await db.settings.put({ key: 'app', ...settingsCache });
  return settingsCache;
}

// Цель, действующая на дату (последняя с from <= date)
export async function goalFor(date) {
  const goals = await db.goals.where('from').belowOrEqual(date).toArray();
  if (!goals.length) return { ...DEFAULT_GOAL };
  goals.sort((a, b) => (a.from < b.from ? 1 : -1));
  const g = goals[0];
  return { ...DEFAULT_GOAL, ...g };
}
export async function goalsHistory() {
  return (await db.goals.toArray()).sort((a, b) => (a.from < b.from ? 1 : -1));
}

// ---- Тренировки ----
export async function workoutByDate(date) {
  return (await db.workouts.where('date').equals(date).toArray())[0] || null;
}
export async function getOrCreateWorkout(date) {
  let w = await workoutByDate(date);
  if (!w) { const id = await db.workouts.add({ date, notes: '', createdAt: Date.now() }); w = await db.workouts.get(id); }
  return w;
}
export function e1rm(w, r) { return w && r ? w * (1 + r / 30) : 0; }

// Последняя сессия упражнения до даты (не включая её)
export async function lastSession(exerciseId, beforeDate) {
  const sets = await db.sets.where('exerciseId').equals(exerciseId)
    .and(s => s.date < beforeDate).toArray();
  if (!sets.length) return null;
  sets.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt - b.createdAt);
  const lastDate = sets[sets.length - 1].date;
  return { date: lastDate, sets: sets.filter(s => s.date === lastDate) };
}
// Рекорды упражнения до даты (minW — для тренажёров с противовесом, где меньше = тяжелее)
export async function recordsBefore(exerciseId, beforeDate) {
  const sets = await db.sets.where('exerciseId').equals(exerciseId)
    .and(s => s.date < beforeDate).toArray();
  let maxW = 0, maxE = 0, minW = null;
  for (const s of sets) {
    if (s.weightKg > maxW) maxW = s.weightKg;
    if (minW === null || s.weightKg < minW) minW = s.weightKg;
    const e = e1rm(s.weightKg, s.reps);
    if (e > maxE) maxE = e;
  }
  return { maxW, maxE, minW };
}
// Последние рабочие веса (уникальные, свежие сверху)
export async function recentWeights(exerciseId, limit = 4) {
  const sets = await db.sets.where('exerciseId').equals(exerciseId).toArray();
  sets.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt));
  const out = [];
  for (const s of sets) {
    if (!out.includes(s.weightKg)) out.push(s.weightKg);
    if (out.length >= limit) break;
  }
  return out;
}

// ---- Питание ----
export async function foodForDate(date) {
  return db.foodEntries.where('date').equals(date).toArray();
}
export function foodTotals(entries) {
  const t = { kcal: 0, protein: 0, fat: 0, carbs: 0 };
  for (const e of entries) { t.kcal += e.kcal || 0; t.protein += e.protein || 0; t.fat += e.fat || 0; t.carbs += e.carbs || 0; }
  return t;
}

// ---- Дневник дня ----
export async function dayLog(date) {
  const r = await db.dayLogs.get(date);
  return r || { date, bodyWeight: null, steps: null, waist: null, chest: null, hips: null, notes: '' };
}
export async function weightEntries(from, to) {
  const rows = await db.dayLogs.toArray();
  return rows.filter(r => r.bodyWeight && r.date >= from && r.date <= to)
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

// Полный сброс: очистка всех таблиц, заводские настройки и каталог упражнений
export async function resetAll() {
  const tables = [db.exercises, db.workouts, db.sets, db.foodEntries, db.foodProducts, db.dayLogs, db.goals, db.settings];
  await db.transaction('rw', tables, async () => {
    await Promise.all(tables.map(t => t.clear()));
    await db.exercises.bulkAdd(SEED_EXERCISES.map(e => ({ ...e, archived: false })));
    await db.settings.put({ key: 'app', ...DEFAULT_SETTINGS, seedV: 2 });
  });
  settingsCache = null;
}

// Полный дамп для бэкапа
export async function exportDump() {
  return {
    meta: { app: 'fitness-tracker', version: 1, exportedAt: new Date().toISOString() },
    exercises: await db.exercises.toArray(),
    workouts: await db.workouts.toArray(),
    sets: await db.sets.toArray(),
    foodEntries: await db.foodEntries.toArray(),
    foodProducts: await db.foodProducts.toArray(),
    dayLogs: await db.dayLogs.toArray(),
    goals: await db.goals.toArray(),
    settings: await db.settings.toArray(),
  };
}
export async function importDump(dump) {
  if (!dump || dump.meta?.app !== 'fitness-tracker') throw new Error('Файл не похож на бэкап Фитнес-дневника');
  await db.transaction('rw', [db.exercises, db.workouts, db.sets, db.foodEntries, db.foodProducts, db.dayLogs, db.goals, db.settings], async () => {
    await Promise.all([db.exercises, db.workouts, db.sets, db.foodEntries, db.foodProducts, db.dayLogs, db.goals, db.settings].map(t => t.clear()));
    if (dump.exercises?.length) await db.exercises.bulkAdd(dump.exercises, { allKeys: true });
    if (dump.workouts?.length) await db.workouts.bulkAdd(dump.workouts, { allKeys: true });
    if (dump.sets?.length) await db.sets.bulkAdd(dump.sets, { allKeys: true });
    if (dump.foodEntries?.length) await db.foodEntries.bulkAdd(dump.foodEntries, { allKeys: true });
    if (dump.foodProducts?.length) await db.foodProducts.bulkAdd(dump.foodProducts, { allKeys: true });
    if (dump.dayLogs?.length) await db.dayLogs.bulkAdd(dump.dayLogs, { allKeys: true });
    if (dump.goals?.length) await db.goals.bulkAdd(dump.goals, { allKeys: true });
    if (dump.settings?.length) await db.settings.bulkAdd(dump.settings, { allKeys: true });
  });
  settingsCache = null;
}
