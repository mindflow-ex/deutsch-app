// Интервальное повторение на FSRS (ts-fsrs), тот же алгоритм, что в современном Anki.
// Карточка хранится в IndexedDB как { fsrs: {...поля ts-fsrs, даты строками}, seen, word? }.
import { fsrs, generatorParameters, createEmptyCard, Rating } from 'ts-fsrs';

const scheduler = fsrs(generatorParameters({ enable_fuzz: true, request_retention: 0.9, maximum_interval: 365 }));

// Кнопки в приложении → оценки FSRS.
export const GRADES = { forgot: Rating.Again, unsure: Rating.Hard, know: Rating.Good, easy: Rating.Easy };

const toStore = (c) => ({ ...c, due: c.due.toISOString(), last_review: c.last_review ? c.last_review.toISOString() : null });
const fromStore = (c) => ({ ...c, due: new Date(c.due), last_review: c.last_review ? new Date(c.last_review) : undefined });

export const newState = (now = new Date()) => toStore(createEmptyCard(now));

// Карточки этапа 1 (коробки Лейтнера: { box, due: 'YYYY-MM-DD' }) превращаем в новые FSRS-карточки с тем же сроком.
export function ensureState(rec) {
  if (rec?.fsrs) return rec.fsrs;
  const due = rec?.due ? new Date(rec.due + 'T00:00:00') : new Date();
  return toStore(createEmptyCard(isNaN(due) ? new Date() : due));
}

export function grade(rec, g, now = new Date()) {
  const card = fromStore(ensureState(rec));
  return toStore(scheduler.next(card, now, GRADES[g]).card);
}

export const isDue = (rec, now = new Date()) => new Date(ensureState(rec).due) <= now;

// Подписи на кнопках: через сколько карточка вернётся при каждой оценке.
export function preview(rec, now = new Date()) {
  const card = fromStore(ensureState(rec));
  const all = scheduler.repeat(card, now);
  const out = {};
  for (const [name, r] of Object.entries(GRADES)) out[name] = human(all[r].card.due - now);
  return out;
}
function human(ms) {
  const min = Math.max(1, Math.round(ms / 60000));
  if (min < 60) return `${min} мин`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} ч`;
  const d = Math.round(h / 24);
  if (d < 31) return `${d} дн.`;
  const m = Math.round(d / 30);
  return m < 12 ? `${m} мес.` : `${Math.round(d / 365)} г.`;
}
