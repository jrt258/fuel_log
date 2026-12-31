const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const data = require('../fuel-data.js');
const storage = initial => {
  const map = new Map(Object.entries(initial));
  return { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) };
};
test('local calendar date uses device timezone, not UTC or New York', () => {
  for (const [zone, expected] of [['America/New_York','2026-12-30'], ['Asia/Tokyo','2026-12-31'], ['Pacific/Honolulu','2026-12-30']]) {
    const r = spawnSync(process.execPath, ['-e', "console.log(require('./fuel-data.js').localDateKey(new Date('2026-12-31T02:00:00Z')))"], { env: { ...process.env, TZ: zone }, encoding: 'utf8' });
    assert.equal(r.status, 0); assert.equal(r.stdout.trim(), expected);
  }
});
test('calendar arithmetic handles leap days, DST and year boundaries', () => {
  assert.deepEqual(data.dateRange('2024-03-01', 3), ['2024-02-28','2024-02-29','2024-03-01']);
  assert.deepEqual(data.dateRange('2026-03-09', 3), ['2026-03-07','2026-03-08','2026-03-09']);
  assert.equal(data.shiftDate('2026-01-01', -1), '2025-12-31');
  assert.equal(data.validLogDate('2026-02-29','2026-12-31'), false);
  assert.equal(data.validLogDate('2027-01-01','2026-12-31'), false);
  assert.equal(data.validLogDate('2026-12-31','2026-12-31'), true);
});
test('food validates explicit zero, unknown values and portions', () => {
  assert.deepEqual(data.foodValues('0','100',2), { protein:0, calories:100, totalProtein:0, totalCalories:200 });
  assert.deepEqual(data.foodValues('','100',1), { protein:null, calories:100, totalProtein:null, totalCalories:100 });
  for (const args of [['','',1],['-1','20',1],['Infinity','20',1],['20','20',0],['20','20',0.001],['20','20',100]]) assert.throws(() => data.foodValues(...args));
  assert.deepEqual(data.foodValues('12','100',1.5), {protein:12,calories:100,totalProtein:18,totalCalories:150});
  assert.equal(data.foodValues('12.25','12.5',2).totalProtein, 24.5);
  assert.throws(() => data.numberInput('NaN'));
});
test('legacy IDs are deterministic and persist when other rows are removed', () => {
  const original = [{name:'A', protein:0,calories:40}, {name:'A',protein:20,calories:200,qty:2}];
  const migrated = data.migrateFoodLog(original,'2026-12-30');
  assert.deepEqual(migrated, data.migrateFoodLog(original,'2026-12-30'));
  assert.notEqual(migrated[0].id,migrated[1].id);
  assert.deepEqual(migrated.map(({id,...f})=>f), original);
  assert.deepEqual(data.migrateFoodLog(migrated.slice(1),'2026-12-30'), migrated.slice(1));
});
test('missing days, zero and incomplete nutrient totals remain distinct', () => {
  assert.equal(data.summarize([]).calories,null);
  assert.equal(data.summarize([{protein:0,calories:0}]).protein,0);
  const result = data.summarize([{protein:null,calories:30},{protein:20,calories:50}]);
  assert.equal(result.protein,null); assert.equal(result.knownProtein,20); assert.equal(result.missingProtein,1);
  assert.equal(result.calories,80);
});
test('legacy keys and values are preserved; invalid stored data cannot be overwritten', () => {
  const entries = [{name:'Old food',protein:0,calories:100}];
  const raw = JSON.stringify(entries);
  const s = storage({'fl_food_2026-12-30':raw,fl_goals:'{"protein":150,"calories":2200,"weight":170}',fl_weight:'[{"date":"2026-12-30","weight":170}]',fl_recent:raw});
  for (const key of ['fl_food_2026-12-30','fl_goals','fl_weight','fl_recent']) {
    const before = s.getItem(key); data.read(s,key,null); assert.equal(s.getItem(key),before);
  }
  data.write(s,'fl_food_2026-12-30',data.migrateFoodLog(entries,'2026-12-30'));
  assert.equal(data.read(s,'fl_food_2026-12-30',[])[0].protein,0);
  for (const invalid of ['{broken','{}','null','[{"name":12}]']) {
    const broken = storage({'fl_food_2026-12-30':invalid});
    assert.throws(()=>data.read(broken,'fl_food_2026-12-30',[]));
    assert.throws(()=>data.write(broken,'fl_food_2026-12-30',[]));
    assert.equal(broken.getItem('fl_food_2026-12-30'),invalid);
  }
});
test('browser storage exceptions propagate instead of claiming success', () => {
  assert.throws(()=>data.read({getItem(){throw new Error('blocked')}},'fl_recent',[]));
  assert.throws(()=>data.write({getItem(){return null},setItem(){throw new Error('quota')}},'fl_recent',[]));
});
test('food text is escaped in HTML text and attribute contexts', () => {
  assert.equal(data.escapeHTML('<img src=x onerror="evil()"> & \''),'&lt;img src=x onerror=&quot;evil()&quot;&gt; &amp; &#39;');
});
test('per-serving snapshots preserve unknowns, legacy totals and favorite identity', () => {
  const legacy = {name:'Rice',qty:3,protein:null,calories:100};
  assert.deepEqual(data.templateFromEntry(legacy),{name:'Rice',protein:null,calories:100/3});
  const entry=data.makeFoodEntry('Rice',data.foodValues('','123',0.5),0.5,'id');
  assert.deepEqual(entry,{id:'id',name:'Rice',protein:null,calories:62,qty:0.5,perProtein:null,perCalories:123});
  assert.deepEqual(data.templateFromEntry(entry),{name:'Rice',protein:null,calories:123});
  assert.notEqual(data.templateKey({name:'Rice',protein:0,calories:123}),data.templateKey(data.templateFromEntry(entry)));
  const s=storage({'fl_favorites':'{broken'});
  assert.throws(()=>data.write(s,'fl_favorites',[]));
  assert.equal(s.getItem('fl_favorites'),'{broken');
});
