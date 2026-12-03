// Локальное хранилище прогресса в IndexedDB. Всё работает без сервера.
import { openDB } from 'idb';
import { newState, grade as fsrsGrade, isDue } from './srs.js';

const dbp = openDB('deutsch-zu-zweit', 2, {
  upgrade(db, oldVersion) {
    if (oldVersion < 1) {
      db.createObjectStore('kv');
      db.createObjectStore('progress'); // lessonId -> { done, correct, total, date }
      db.createObjectStore('cards'); // wordId -> { fsrs, seen, word? } (на этапе 1 было { box, due, seen })
      db.createObjectStore('mistakes', { keyPath: 'id', autoIncrement: true });
      db.createObjectStore('days'); // 'YYYY-MM-DD' -> { minutes, lessons }
      db.createObjectStore('tutor', { keyPath: 'id', autoIncrement: true });
    }
    if (oldVersion < 2) db.createObjectStore('rules'); // ruleId -> { fsrs, errors, lastError } — правила, в которых были ошибки
  }
});

export const today = () => new Date().toLocaleDateString('sv-SE');

export async function get(store, key) { return (await dbp).get(store, key); }
export async function put(store, value, key) { return (await dbp).put(store, value, key); }
export async function all(store) { return (await dbp).getAll(store); }
export async function allKeys(store) { return (await dbp).getAllKeys(store); }
export async function del(store, key) { return (await dbp).delete(store, key); }

export const getKV = (k, d = null) => get('kv', k).then((v) => v ?? d);
export const setKV = (k, v) => put('kv', v, k);

export async function markDay(minutes = 0, lessons = 0) {
  const d = today();
  const cur = (await get('days', d)) || { minutes: 0, lessons: 0 };
  await put('days', { minutes: cur.minutes + minutes, lessons: cur.lessons + lessons }, d);
}

// Серия: пропуск одного дня в календарной неделе не сбрасывает серию.
export async function streak() {
  const days = new Set(await allKeys('days'));
  let count = 0;
  const skippedWeeks = new Set();
  const d = new Date();
  if (!days.has(today())) d.setDate(d.getDate() - 1);
  for (let i = 0; i < 400; i++) {
    const key = d.toLocaleDateString('sv-SE');
    if (days.has(key)) count++;
    else {
      const week = weekKey(d);
      if (skippedWeeks.has(week) || count === 0) break;
      skippedWeeks.add(week);
    }
    d.setDate(d.getDate() - 1);
  }
  return count;
}
function weekKey(d) {
  const t = new Date(d); t.setHours(0, 0, 0, 0);
  t.setDate(t.getDate() + 3 - ((t.getDay() + 6) % 7));
  const w1 = new Date(t.getFullYear(), 0, 4);
  return t.getFullYear() + '-' + Math.round(((t - w1) / 864e5 - 3 + ((w1.getDay() + 6) % 7)) / 7);
}

// Интервальное повторение слов: FSRS (см. srs.js).
export async function addCards(wordIds) {
  for (const id of wordIds) {
    if (!(await get('cards', id))) await put('cards', { fsrs: newState(), seen: 0 }, id);
  }
}
export async function gradeCard(id, grade) { // grade: 'forgot' | 'unsure' | 'know' | 'easy'
  const c = (await get('cards', id)) || { seen: 0 };
  const { box, due, ...rest } = c; // поля этапа 1 больше не нужны
  await put('cards', { ...rest, fsrs: fsrsGrade(c, grade), seen: (c.seen || 0) + 1, last: grade }, id);
}
async function dueIn(store) {
  const db = await dbp;
  const keys = await db.getAllKeys(store);
  const vals = await db.getAll(store);
  const now = new Date();
  return keys.filter((k, i) => isDue(vals[i], now));
}
export const dueCards = () => dueIn('cards');

// Повторение правил: ошибка в задании ставит правило в очередь (не чаще одного раза в день).
export const dueRules = () => dueIn('rules');
export async function gradeRule(id, grade) {
  const r = (await get('rules', id)) || { errors: 0 };
  await put('rules', { ...r, fsrs: fsrsGrade(r, grade) }, id);
}
async function flagRule(ruleId) {
  if (!ruleId) return;
  const r = await get('rules', ruleId);
  const t = today();
  if (!r) return put('rules', { fsrs: newState(), errors: 1, lastError: t }, ruleId);
  if (r.lastError === t) return put('rules', { ...r, errors: r.errors + 1 }, ruleId);
  await put('rules', { ...r, fsrs: fsrsGrade(r, 'forgot'), errors: r.errors + 1, lastError: t }, ruleId);
}

export async function addMistake(m) {
  await put('mistakes', { ...m, date: today() });
  await flagRule(m.rule);
}

export async function exportAll() {
  const db = await dbp;
  const out = {};
  for (const s of db.objectStoreNames) {
    const keys = await db.getAllKeys(s);
    const vals = await db.getAll(s);
    out[s] = keys.map((k, i) => [k, vals[i]]);
  }
  return { app: 'deutsch-zu-zweit', version: 1, exported: new Date().toISOString(), data: out };
}
export async function importAll(json) {
  if (json?.app !== 'deutsch-zu-zweit') throw new Error('Это не файл прогресса приложения');
  const db = await dbp;
  for (const [store, rows] of Object.entries(json.data)) {
    if (!db.objectStoreNames.contains(store)) continue;
    const tx = db.transaction(store, 'readwrite');
    await tx.store.clear();
    const inline = !!tx.store.keyPath;
    for (const [k, v] of rows) await (inline ? tx.store.put(v) : tx.store.put(v, k));
    await tx.done;
  }
}
export async function addCustomCard(word) {
  const id = 'x:' + word.de.toLowerCase();
  if (!(await get('cards', id))) await put('cards', { fsrs: newState(), seen: 0, word }, id);
}
