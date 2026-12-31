/* Pure data helpers shared by the static app and Node tests. */
(function (root) {
  'use strict';
  const pad = n => String(n).padStart(2, '0');
  function localDateKey(date = new Date()) {
    return `${String(date.getFullYear()).padStart(4, '0')}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }
  // Calendar arithmetic, not elapsed milliseconds: independent of DST.
  function calendarDate(key) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
    const [y, m, d] = key.split('-').map(Number);
    const date = new Date(0);
    date.setUTCFullYear(y, m - 1, d);
    if (y < 1 || date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
    return date;
  }
  function shiftDate(key, days) {
    const date = calendarDate(key);
    if (!date) throw new Error('Invalid calendar date');
    date.setUTCDate(date.getUTCDate() + days);
    return `${String(date.getUTCFullYear()).padStart(4, '0')}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
  }
  function dateRange(end, count) {
    return Array.from({ length: count }, (_, i) => shiftDate(end, i - count + 1));
  }
  function validLogDate(key, today) {
    return !!calendarDate(key) && key <= today;
  }
  function numberInput(raw, { min = 0, max = Number.MAX_SAFE_INTEGER, optional = false } = {}) {
    if (String(raw).trim() === '') {
      if (optional) return null;
      throw new Error('Enter a number.');
    }
    const n = Number(raw);
    if (!Number.isFinite(n) || n < min || n > max) throw new Error('Enter a valid number in range.');
    return n;
  }
  function foodValues(proteinRaw, caloriesRaw, quantity) {
    const protein = numberInput(proteinRaw, { optional: true, max: Number.MAX_SAFE_INTEGER / 990 });
    const calories = numberInput(caloriesRaw, { optional: true, max: Number.MAX_SAFE_INTEGER / 99 });
    if (protein === null && calories === null) throw new Error('Enter calories, protein, or both.');
    if (!Number.isFinite(quantity) || quantity < 0.01 || quantity > 99) throw new Error('Servings must be between 0.01 and 99.');
    return { protein, calories, totalProtein: protein === null ? null : Math.round(protein * quantity * 10) / 10,
      totalCalories: calories === null ? null : Math.round(calories * quantity) };
  }
  const finite = n => typeof n === 'number' && Number.isFinite(n);
  const nutrient = n => n == null || finite(n);
  const record = o => o && typeof o === 'object' && !Array.isArray(o);
  function validStored(key, value) {
    if (key.startsWith('fl_food_') || key === 'fl_recent' || key === 'fl_favorites') {
      return Array.isArray(value) && value.every(f => record(f) && typeof f.name === 'string' &&
        nutrient(f.protein) && nutrient(f.calories) && nutrient(f.perProtein) && nutrient(f.perCalories) && (f.qty == null || finite(f.qty)));
    }
    if (key === 'fl_weight') return Array.isArray(value) && value.every(w => record(w) && !!calendarDate(w.date) && finite(w.weight));
    if (key === 'fl_goals') return record(value) && ['protein','calories','weight'].every(k => value[k] == null || finite(value[k]));
    return false;
  }
  function read(storage, key, fallback) {
    const raw = storage.getItem(key);
    if (raw === null) return fallback;
    const value = JSON.parse(raw);
    if (!validStored(key, value)) throw new Error('Unexpected stored data format');
    return value;
  }
  function write(storage, key, value) {
    if (!validStored(key, value)) throw new Error('Invalid data');
    // Refuse to overwrite an unreadable or unexpected existing value.
    read(storage, key, null);
    storage.setItem(key, JSON.stringify(value));
  }
  function migrateFoodLog(entries, date) {
    const used = new Set();
    return entries.map((entry, index) => {
      let id = typeof entry.id === 'string' && entry.id ? entry.id : 'legacy-' + date + '-' + index;
      while (used.has(id)) id += '-duplicate';
      used.add(id);
      return { ...entry, id };
    });
  }
  // Existing entries contain rounded totals; only new entries store original per-serving values.
  function templateFromEntry(entry) {
    const qty = Number.isFinite(entry.qty) && entry.qty > 0 ? entry.qty : 1;
    return { name: entry.name,
      protein: Object.hasOwn(entry, 'perProtein') ? entry.perProtein : entry.protein == null ? null : entry.protein / qty,
      calories: Object.hasOwn(entry, 'perCalories') ? entry.perCalories : entry.calories == null ? null : entry.calories / qty };
  }
  function makeFoodEntry(name, values, qty, id) {
    return { id, name, protein: values.totalProtein, calories: values.totalCalories,
      qty, perProtein: values.protein, perCalories: values.calories };
  }
  function templateKey(item) {
    return JSON.stringify([item.name.trim().toLowerCase(), item.protein ?? null, item.calories ?? null]);
  }
  function summarize(entries) {
    const result = { protein: null, calories: null, knownProtein: 0, knownCalories: 0, missingProtein: 0, missingCalories: 0, count: entries.length };
    for (const f of entries) {
      for (const [key, cap] of [['protein', 'Protein'], ['calories', 'Calories']]) {
        if (finite(f[key])) result['known' + cap] += f[key];
        else result['missing' + cap]++;
      }
    }
    if (entries.length && !result.missingProtein) result.protein = result.knownProtein;
    if (entries.length && !result.missingCalories) result.calories = result.knownCalories;
    return result;
  }
  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  }
  const api = { localDateKey, calendarDate, shiftDate, dateRange, validLogDate, numberInput, foodValues, read, write, migrateFoodLog, templateFromEntry, makeFoodEntry, templateKey, summarize, escapeHTML };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FuelData = api;
})(globalThis);
