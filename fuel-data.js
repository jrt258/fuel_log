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
    if (key === 'fl_goals') return record(value) && ['protein','calories','weight'].every(k => value[k] == null || finite(value[k])) &&
      (!Object.hasOwn(value, 'goalHistory') || validGoalHistory(value.goalHistory));
    return false;
  }
  function read(storage, key, fallback) {
    assertNoRestore(storage);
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
  // Chart calculations are calendar-based and intentionally return unrounded values.
  // The renderer decides display precision; no missing observation is filled with zero.
  const goalKeys = ['protein', 'calories', 'weight'];
  function validGoalHistory(history) {
    return Array.isArray(history) && history.every((entry, i) => record(entry) &&
      !!calendarDate(entry.date) && (i === 0 || history[i - 1].date < entry.date) &&
      goalKeys.every(key => finite(entry[key]) && entry[key] >= 0));
  }
  function recordGoalHistory(previous, next, date) {
    if (!calendarDate(date)) throw new Error('Invalid goal date.');
    const history = previous.goalHistory ?? [];
    if (!validGoalHistory(history)) throw new Error('Invalid goal history.');
    const snapshot = { date };
    for (const key of goalKeys) {
      if (!finite(next[key]) || next[key] < 0) throw new Error('Invalid goal.');
      snapshot[key] = next[key];
    }
    const last = history.at(-1);
    // A clock/time-zone move backwards must not silently rewrite a later goal.
    if (last && date < last.date) throw new Error('Goal history contains a later date. Check your device date.');
    let updated = history.slice();
    if (!last || goalKeys.some(key => last[key] !== snapshot[key])) {
      if (last?.date === date) updated.pop();
      updated.push(snapshot);
    }
    return { ...previous, ...next, goalHistory: updated };
  }
  function goalAt(history, date) {
    let effective = null;
    for (const entry of history) {
      if (entry.date > date) break;
      effective = entry;
    }
    return effective;
  }
  function goalReference(history, dates, key) {
    const values = dates.map(date => {
      const effective = goalAt(history, date);
      return effective && effective[key] > 0 ? effective[key] : null;
    });
    const knownDays = values.filter(v => v !== null).length;
    const distinct = new Set(values.filter(v => v !== null));
    return { value: knownDays === dates.length && distinct.size === 1 ? values[0] : null,
      knownDays, varies: distinct.size > 1 };
  }
  function keyFromDate(date) {
    return `${String(date.getUTCFullYear()).padStart(4, '0')}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
  }
  function shiftMonths(key, months) {
    const date = calendarDate(key);
    if (!date || !Number.isInteger(months)) throw new Error('Invalid month shift.');
    const day = date.getUTCDate();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + months);
    const last = new Date(date);
    last.setUTCMonth(last.getUTCMonth() + 1, 0);
    date.setUTCDate(Math.min(day, last.getUTCDate()));
    return keyFromDate(date);
  }
  function datesBetween(start, end) {
    const first = calendarDate(start), last = calendarDate(end);
    if (!first || !last || first > last) throw new Error('Invalid calendar interval.');
    return dateRange(end, Math.round((last - first) / 86400000) + 1);
  }
  const chartRanges = {
    '7D': { days: 7, intake: 'day', weight: 'day' },
    '1M': { months: 1, intake: 'week', weight: 'day' },
    '3M': { months: 3, intake: 'week', weight: 'week' },
    '6M': { months: 6, intake: 'month', weight: 'month' },
    '1Y': { months: 12, intake: 'month', weight: 'month' }
  };
  function chartRange(range, end, today) {
    const config = Object.hasOwn(chartRanges, range) ? chartRanges[range] : null;
    if (!config || !calendarDate(today) || !validLogDate(end, today)) throw new Error('Invalid chart range.');
    // Trailing calendar months: subtract from the exclusive day after the anchor.
    const start = config.days ? shiftDate(end, 1 - config.days) : shiftMonths(shiftDate(end, 1), -config.months);
    if (!calendarDate(start)) throw new Error('Chart range outside supported calendar.');
    return { range, start, end, today, containsToday: end === today,
      intakeGranularity: config.intake, weightGranularity: config.weight };
  }
  function naturalPeriod(date, granularity) {
    if (granularity === 'day') return { start: date, end: date };
    if (granularity === 'week') {
      const weekday = calendarDate(date).getUTCDay();
      const start = shiftDate(date, -((weekday + 6) % 7));
      return { start, end: shiftDate(start, 6) };
    }
    if (granularity === 'month') {
      const start = date.slice(0, 7) + '-01';
      return { start, end: shiftDate(shiftMonths(start, 1), -1) };
    }
    throw new Error('Invalid granularity.');
  }
  function chartBuckets(dates, granularity, today) {
    const buckets = [];
    for (const date of dates) {
      const natural = naturalPeriod(date, granularity);
      let bucket = buckets.at(-1);
      if (!bucket || bucket.periodStart !== natural.start) {
        bucket = { periodStart: natural.start, periodEnd: natural.end, dates: [] };
        buckets.push(bucket);
      }
      bucket.dates.push(date);
    }
    return buckets.map(bucket => {
      const start = bucket.dates[0], end = bucket.dates.at(-1);
      return { ...bucket, start, end, eligibleDays: bucket.dates.length,
        partialPeriod: start !== bucket.periodStart || end !== bucket.periodEnd,
        containsToday: end === today };
    });
  }
  const mean = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  function intakeStats(days) {
    const logged = days.filter(day => day.totals?.count > 0);
    const unreadableDays = days.filter(day => day.totals === null).length;
    const result = { eligibleDays: days.length, loggedDays: logged.length, unreadableDays,
      unloggedDays: days.length - logged.length - unreadableDays };
    for (const metric of ['protein', 'calories']) {
      // A day with an unknown nutrient is excluded only from that metric's mean.
      const known = logged.map(day => day.totals[metric]).filter(finite);
      result[metric] = { value: mean(known), knownDays: known.length, unknownDays: logged.length - known.length };
    }
    return result;
  }
  function weightStats(measurements, eligibleDays) {
    return { value: mean(measurements.map(m => m.weight)), measurements: measurements.slice(),
      measurementCount: measurements.length, measuredDays: new Set(measurements.map(m => m.date)).size, eligibleDays };
  }
  function buildTrendData({ range, end, today, foodForDate, weights = [], goalHistory = [] }) {
    const selection = chartRange(range, end, today);
    const weightDataAvailable = weights !== null, goalHistoryAvailable = goalHistory !== null;
    if (goalHistoryAvailable && !validGoalHistory(goalHistory)) throw new Error('Invalid goal history.');
    goalHistory = goalHistory ?? [];
    const dates = datesBetween(selection.start, selection.end);
    // Callback returns [] for no logged food, null for unreadable data.
    const daily = dates.map(date => {
      const entries = foodForDate(date);
      if (entries !== null && !Array.isArray(entries)) throw new Error('Invalid daily food records.');
      return { date, totals: entries === null ? null : summarize(entries), potentiallyIncomplete: date === today };
    });
    const byDate = new Map(daily.map(day => [day.date, day]));
    const measurements = (weights ?? []).filter(w => calendarDate(w.date) && w.date <= today && finite(w.weight) && w.weight > 0)
      .map(w => ({ date: w.date, weight: w.weight })).sort((a, b) => a.date.localeCompare(b.date));
    const inPeriod = (start, end) => measurements.filter(w => start <= w.date && w.date <= end);
    const intake = chartBuckets(dates, selection.intakeGranularity, today).map(bucket => ({
      ...bucket, ...intakeStats(bucket.dates.map(date => byDate.get(date))),
      goals: Object.fromEntries(['protein', 'calories'].map(key => [key, goalReference(goalHistory, bucket.dates, key)]))
    }));
    const weight = chartBuckets(dates, selection.weightGranularity, today).map(bucket => ({
      ...bucket, ...weightStats(inPeriod(bucket.start, bucket.end), bucket.eligibleDays),
      goal: goalReference(goalHistory, bucket.dates, 'weight'),
      // Short-range rolling averages look back before the visible range when needed.
      ...(selection.weightGranularity === 'day' ? { rolling: {
        start: shiftDate(bucket.end, -6), end: bucket.end,
        ...weightStats(inPeriod(shiftDate(bucket.end, -6), bucket.end), 7)
      } } : {})
    }));
    return { ...selection, weightDataAvailable, goalHistoryAvailable, daily, intake, weight,
      summary: { intake: intakeStats(daily), weight: weightStats(inPeriod(selection.start, selection.end), dates.length) },
      // Today is included when the nutrient is known, even though more food may be logged later.
      currentDayPolicy: 'included-if-known; potentially-incomplete' };
  }
  // Versioned, local-only portability. Only FuelLog's known keys are ever touched.
  const restoreJournalKey = 'fl_restore_journal_v1';
  const portableKeys = new Set(['fl_weight', 'fl_goals', 'fl_recent', 'fl_favorites']);
  function isPortableKey(key) {
    return typeof key === 'string' && (portableKeys.has(key) ||
      (key.startsWith('fl_food_') && !!calendarDate(key.slice(8))));
  }
  function portableStorageKeys(storage) {
    const keys = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (isPortableKey(key)) keys.push(key);
      else if (key?.startsWith('fl_food_')) throw new Error('An existing food date key is invalid. No data was changed.');
    }
    return [...new Set(keys)].sort();
  }
  function assertNoRestore(storage) {
    if (storage.getItem(restoreJournalKey) !== null) throw new Error('An unfinished restore must be recovered first.');
  }
  function validateBackup(backup) {
    if (!record(backup) || backup.format !== 'FuelLog' || backup.version !== 1 ||
      typeof backup.exportedAt !== 'string' || !Number.isFinite(Date.parse(backup.exportedAt)) ||
      !record(backup.records)) throw new Error('Choose a valid FuelLog version 1 backup.');
    for (const [key, value] of Object.entries(backup.records)) {
      if (!isPortableKey(key) || !validStored(key, value)) throw new Error('The backup contains an invalid or unsupported record.');
    }
    return backup;
  }
  function parseBackup(text) {
    let backup;
    try { backup = JSON.parse(text); } catch { throw new Error('The file is not valid JSON.'); }
    return validateBackup(backup);
  }
  function createBackup(storage, now = new Date()) {
    assertNoRestore(storage);
    const records = {};
    for (const key of portableStorageKeys(storage)) {
      const value = read(storage, key, null);
      if (value === null) throw new Error('Saved data changed during export. Try again.');
      records[key] = value;
    }
    return validateBackup({format:'FuelLog',version:1,exportedAt:now.toISOString(),records});
  }
  function backupSummary(backup) {
    const records = validateBackup(backup).records;
    const foods = Object.entries(records).filter(([key])=>key.startsWith('fl_food_'));
    return { foodDays:foods.filter(([,entries])=>entries.length>0).length,
      foodEntries:foods.reduce((sum,[,entries])=>sum+entries.length,0),
      weights:(records.fl_weight??[]).length, favorites:(records.fl_favorites??[]).length,
      recents:(records.fl_recent??[]).length, goals:Object.hasOwn(records,'fl_goals') };
  }
  // The journal is committed before data is touched. It contains the exact original
  // raw strings, including records that may be unreadable, and all touched keys.
  // Recovery is idempotent and removes only the listed FuelLog records. If storage
  // becomes inaccessible the journal survives, and normal app reads/writes stop.
  function recoverRestore(storage) {
    const raw = storage.getItem(restoreJournalKey);
    if (raw === null) return false;
    const journal = JSON.parse(raw);
    if (!record(journal) || journal.version !== 1 || !Array.isArray(journal.before) ||
      !journal.before.every(item=>record(item) && isPortableKey(item.key) &&
        (item.raw === null || typeof item.raw === 'string')) ||
      new Set(journal.before.map(item=>item.key)).size !== journal.before.length) {
      throw new Error('Restore recovery record is invalid. Do not clear browser data.');
    }
    // Remove replacements first so the original values fit within the same quota
    // that existed when the journal was successfully written.
    for (const item of journal.before) storage.removeItem(item.key);
    for (const item of journal.before) if (item.raw !== null) storage.setItem(item.key,item.raw);
    storage.removeItem(restoreJournalKey);
    return true;
  }
  function restoreBackup(storage, backup) {
    const records = validateBackup(backup).records;
    assertNoRestore(storage);
    // Serialize before mutation, including unknown legacy fields that are retained.
    const incoming = Object.entries(records).map(([key,value])=>[key,JSON.stringify(value)]);
    const keys = [...new Set([...portableStorageKeys(storage),...incoming.map(([key])=>key)])].sort();
    const before = keys.map(key=>({key,raw:storage.getItem(key)}));
    try { storage.setItem(restoreJournalKey,JSON.stringify({version:1,before})); }
    catch { throw new Error('Restore could not reserve recovery space. Existing data was not changed.'); }
    try {
      for (const key of keys) storage.removeItem(key);
      for (const [key,value] of incoming) storage.setItem(key,value);
      storage.removeItem(restoreJournalKey);
    } catch {
      try { recoverRestore(storage); }
      catch {
        const error = new Error('Restore was interrupted and recovery is pending. Reload without clearing browser data.');
        error.recoveryPending = true;
        throw error;
      }
      throw new Error('Restore failed. Your previous data was restored.');
    }
    return backupSummary(backup);
  }
  function csvCell(value) {
    if (value == null) return '""';
    let text = String(value);
    // Prevent spreadsheet formula injection, even after whitespace/control prefixes.
    // Numeric cells are actual numbers, not user-entered text.
    if (typeof value === 'string' && (/^[\s\u0000-\u001f\u007f\ufeff]*[=+\-@]/u.test(text) || /^[\t\r\n]/.test(text))) text = "'" + text;
    return '"' + text.replace(/"/g,'""') + '"';
  }
  function csvRows(rows) { return rows.map(row=>row.map(csvCell).join(',')).join('\r\n') + '\r\n'; }
  function foodCSV(backup) {
    const records = validateBackup(backup).records;
    const rows = [['date','entry_id','food','servings','protein_total_g','calories_total_kcal','protein_per_serving_g','calories_per_serving_kcal']];
    for (const key of Object.keys(records).filter(key=>key.startsWith('fl_food_')).sort()) {
      const date = key.slice(8);
      for (const entry of migrateFoodLog(records[key],date)) {
        rows.push([date,entry.id,entry.name,entry.qty??1,entry.protein,entry.calories,entry.perProtein,entry.perCalories]);
      }
    }
    return csvRows(rows);
  }
  function weightCSV(backup) {
    const records = validateBackup(backup).records;
    const rows = [['date','weight_lb']];
    for (const entry of [...(records.fl_weight??[])].sort((a,b)=>a.date.localeCompare(b.date))) rows.push([entry.date,entry.weight]);
    return csvRows(rows);
  }
  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  }
  const api = { localDateKey, calendarDate, shiftDate, dateRange, validLogDate, numberInput, foodValues, read, write, migrateFoodLog, templateFromEntry, makeFoodEntry, templateKey, summarize, chartRange, buildTrendData, goalAt, goalReference, recordGoalHistory, createBackup, parseBackup, validateBackup, backupSummary, restoreBackup, recoverRestore, foodCSV, weightCSV, restoreJournalKey, escapeHTML };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FuelData = api;
})(globalThis);
