const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const data = require('../fuel-data.js');
const storage = initial => {
  const map = new Map(Object.entries(initial));
  return { get length(){return map.size}, key:i=>Array.from(map.keys())[i]??null, getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, String(value)), removeItem:key=>map.delete(key), map };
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

const trend = (options = {}) => data.buildTrendData({
  range:'7D', end:'2024-03-06', today:'2024-03-06', foodForDate:()=>[], ...options
});
test('all five chart ranges use trailing calendar intervals and approved granularities', () => {
  for (const [range,start,intake,weight] of [
    ['7D','2024-02-23','day','day'],['1M','2024-02-01','week','day'],
    ['3M','2023-12-01','week','week'],['6M','2023-09-01','month','month'],['1Y','2023-03-01','month','month']
  ]) {
    const r=data.chartRange(range,'2024-02-29','2024-02-29');
    assert.equal(r.start,start); assert.equal(r.end,'2024-02-29');
    assert.equal(r.intakeGranularity,intake);assert.equal(r.weightGranularity,weight);
  }
  assert.equal(data.chartRange('1M','2025-03-30','2025-04-15').start,'2025-02-28');
  assert.equal(data.chartRange('1Y','2024-12-31','2024-12-31').start,'2024-01-01');
  assert.throws(()=>data.chartRange('7D','2024-03-07','2024-03-06'));
  assert.throws(()=>data.chartRange('2M','2024-03-06','2024-03-06'));
});
test('weeks start Monday, clip both ends, and never include future dates', () => {
  const r=trend({range:'1M'});
  assert.equal(r.start,'2024-02-07');
  assert.deepEqual(r.intake.map(b=>[b.start,b.end,b.eligibleDays,b.partialPeriod]),[
    ['2024-02-07','2024-02-11',5,true],['2024-02-12','2024-02-18',7,false],
    ['2024-02-19','2024-02-25',7,false],['2024-02-26','2024-03-03',7,false],
    ['2024-03-04','2024-03-06',3,true]
  ]);
  assert.equal(r.intake.at(-1).periodEnd,'2024-03-10');
  assert.equal(r.intake.at(-1).containsToday,true);
  assert.equal(r.daily.length,29);
  assert.equal(r.daily.filter(d=>d.potentiallyIncomplete).length,1);
});
test('monthly buckets clip partial months and respect leap and year boundaries', () => {
  const r=trend({range:'6M',end:'2024-03-12',today:'2024-03-20'});
  assert.equal(r.start,'2023-09-13');
  assert.equal(r.intake[0].periodStart,'2023-09-01');
  assert.equal(r.intake[0].eligibleDays,18);
  assert.equal(r.intake.find(b=>b.start==='2024-02-01').eligibleDays,29);
  assert.equal(r.intake.at(-1).eligibleDays,12);
  assert.equal(r.daily.some(d=>d.potentiallyIncomplete),false);
  assert.equal(r.containsToday,false);
  assert.equal(r.intake.reduce((sum,b)=>sum+b.eligibleDays,0),r.daily.length);
});
test('intake averages known logged-day totals per metric, never unlogged days or partial nutrition', () => {
  const logs={
    '2024-02-29':[{protein:0,calories:0}],
    '2024-03-01':[{protein:10,calories:100},{protein:null,calories:50}],
    '2024-03-03':[{protein:20,calories:null}],
    '2024-03-04':null,
    '2024-03-06':[{protein:30,calories:100}]
  };
  const r=trend({foodForDate:d=>Object.hasOwn(logs,d)?logs[d]:[]});
  assert.deepEqual(r.summary.intake,{eligibleDays:7,loggedDays:4,unreadableDays:1,unloggedDays:2,
    protein:{value:50/3,knownDays:3,unknownDays:1},calories:{value:250/3,knownDays:3,unknownDays:1}});
  assert.equal(r.intake[0].protein.value,0);
  assert.equal(r.intake[1].protein.value,null);
  assert.equal(r.intake[1].calories.value,150);
  assert.equal(r.intake[2].calories.value,null);
  assert.equal(r.intake.at(-1).containsToday,true);
  assert.match(r.currentDayPolicy,/included-if-known/);
});
test('period summaries weight each known day equally instead of averaging bucket means', () => {
  const r=trend({range:'1M',foodForDate:d=>({
    '2024-02-08':[{protein:0,calories:0}],
    '2024-03-04':[{protein:10,calories:100}],
    '2024-03-05':[{protein:20,calories:200}],
    '2024-03-06':[{protein:30,calories:300}]
  })[d]??[]});
  assert.equal(r.intake[0].calories.value,0);
  assert.equal(r.intake.at(-1).calories.value,200);
  assert.equal(r.summary.intake.calories.value,150);
  assert.equal(r.summary.intake.calories.knownDays,4);
  assert.equal(r.intake[1].calories.value,null);
});
test('rolling weight includes measurements in prior six calendar days, including before selection', () => {
  const weights=[{date:'2024-02-22',weight:190},{date:'2024-02-23',weight:180},
    {date:'2024-02-29',weight:170},{date:'2024-03-02',weight:160},{date:'2024-03-07',weight:999}];
  const r=trend({weights});
  assert.equal(r.weight[0].start,'2024-02-29');
  assert.equal(r.weight[0].value,170);
  assert.equal(r.weight[0].rolling.start,'2024-02-23');
  assert.equal(r.weight[0].rolling.value,175);
  assert.equal(r.weight[0].rolling.measurementCount,2);
  assert.equal(r.weight[1].value,null);
  assert.equal(r.weight[1].rolling.value,170);
  assert.equal(r.weight.at(-1).rolling.value,165);
  assert.equal(r.summary.weight.measurementCount,2);
  const empty=trend();
  assert.equal(empty.weight.at(-1).rolling.value,null);
  assert.equal(empty.weight.at(-1).rolling.measurementCount,0);
});
test('long-range weight means use actual recorded measurements within each clipped bucket', () => {
  const weights=[{date:'2024-02-07',weight:180},{date:'2024-02-08',weight:170},
    {date:'2024-02-08',weight:160},{date:'2024-03-06',weight:150},{date:'2024-03-07',weight:999}];
  const weekly=trend({range:'3M',weights});
  const bucket=weekly.weight.find(b=>b.start==='2024-02-05');
  assert.equal(bucket.value,170);assert.equal(bucket.measurementCount,3);assert.equal(bucket.measuredDays,2);
  assert.equal(bucket.rolling,undefined);
  const monthly=trend({range:'1Y',weights});
  assert.equal(monthly.weight.find(b=>b.start==='2024-02-01').value,170);
  assert.equal(monthly.weight.at(-1).value,150);
  assert.equal(monthly.summary.weight.value,165);
});
test('goal history starts on first explicit save, changes prospectively and replaces same-day saves', () => {
  const old={protein:150,calories:2200,weight:170,extra:'preserve'};
  const first=data.recordGoalHistory(old,old,'2024-02-29');
  assert.equal(old.goalHistory,undefined);
  assert.equal(first.extra,'preserve');
  assert.equal(data.goalAt(first.goalHistory,'2024-02-28'),null);
  assert.equal(data.goalAt(first.goalHistory,'2024-02-29').protein,150);
  const next=data.recordGoalHistory(first,{protein:160,calories:2200,weight:0},'2024-03-03');
  const same=data.recordGoalHistory(next,{protein:165,calories:2200,weight:0},'2024-03-03');
  assert.equal(same.goalHistory.length,2);
  assert.equal(data.goalAt(same.goalHistory,'2024-03-02').protein,150);
  assert.equal(data.goalAt(same.goalHistory,'2024-03-04').protein,165);
  assert.equal(data.recordGoalHistory(same,same,'2024-03-06').goalHistory.length,2);
  assert.throws(()=>data.recordGoalHistory(same,same,'2024-03-02'));
  const s=storage({fl_goals:JSON.stringify(first)});
  data.write(s,'fl_goals',same);
  assert.deepEqual(data.read(s,'fl_goals',{}),same);
  const corrupt=storage({fl_goals:JSON.stringify({...old,goalHistory:[{date:'bad'}]})});
  assert.throws(()=>data.read(corrupt,'fl_goals',{}));
  assert.throws(()=>data.write(corrupt,'fl_goals',same));
});
test('period targets omitted when history is missing, changed, or unset; stable metric remains known', () => {
  const goalHistory=[{date:'2024-02-29',protein:100,calories:2000,weight:170},
    {date:'2024-03-05',protein:120,calories:2000,weight:0}];
  const r=trend({range:'1M',goalHistory});
  const partial=r.intake.find(b=>b.start==='2024-02-26');
  assert.deepEqual(partial.goals.calories,{value:null,knownDays:4,varies:false});
  assert.deepEqual(r.intake.at(-1).goals.protein,{value:null,knownDays:3,varies:true});
  assert.deepEqual(r.intake.at(-1).goals.calories,{value:2000,knownDays:3,varies:false});
  assert.equal(r.weight.at(-1).goal.value,null);
});
test('chart calendar ranges are stable through DST and across time zones', () => {
  for(const TZ of ['America/New_York','Asia/Tokyo','Pacific/Honolulu']) {
    const code="const d=require('./fuel-data.js');const r=d.buildTrendData({range:'7D',end:'2024-03-12',today:'2024-03-12',foodForDate:()=>[]});console.log(r.daily.map(x=>x.date).join(','))";
    const result=spawnSync(process.execPath,['-e',code],{env:{...process.env,TZ},encoding:'utf8'});
    assert.equal(result.status,0);
    assert.equal(result.stdout.trim(),'2024-03-06,2024-03-07,2024-03-08,2024-03-09,2024-03-10,2024-03-11,2024-03-12');
  }
});

const backupDate = new Date('2026-12-31T12:00:00Z');
const fixtureRecords = {
  'fl_food_2024-02-29':[{name:'Legacy, "meal"\nline',protein:0,calories:null,qty:2},{id:'food-1',name:'Half serving',qty:0.5,protein:5,calories:50,perProtein:10,perCalories:100}],
  'fl_food_2026-12-31':[],
  fl_weight:[{date:'2026-12-31',weight:171.5}],
  fl_goals:{protein:150,calories:2200,weight:170,goalHistory:[{date:'2026-12-31',protein:150,calories:2200,weight:170}]},
  fl_recent:[{name:'Recent',protein:null,calories:0}],
  fl_favorites:[{name:'Favorite',protein:0,calories:100}]
};
const serializeRecords = records=>Object.fromEntries(Object.entries(records).map(([k,v])=>[k,JSON.stringify(v)]));
const backup = records=>({format:'FuelLog',version:1,exportedAt:backupDate.toISOString(),records});
test('backup round trip preserves all known records, legacy dates, missing macros, favorites and goal history', () => {
  const source=storage({...serializeRecords(fixtureRecords), unrelated:'do not export'});
  const before=[...source.map];
  const exported=data.createBackup(source,backupDate);
  assert.deepEqual(exported,backup(fixtureRecords));
  assert.deepEqual([...source.map],before);
  assert.deepEqual(data.backupSummary(exported),{foodDays:1,foodEntries:2,weights:1,favorites:1,recents:1,goals:true});
  const target=storage({'fl_food_2020-01-01':'[]',fl_recent:'[]',unrelated:'keep'});
  data.restoreBackup(target,data.parseBackup(JSON.stringify(exported)));
  assert.deepEqual(data.createBackup(target,backupDate),exported);
  assert.equal(target.getItem('fl_food_2020-01-01'),null);
  assert.equal(target.getItem('unrelated'),'keep');
  assert.equal(target.getItem(data.restoreJournalKey),null);
});
test('malformed JSON, wrong versions, invalid dates and foreign/malformed records are refused before touching storage', () => {
  const s=storage(serializeRecords(fixtureRecords)), before=[...s.map];
  assert.throws(()=>data.parseBackup('{invalid'));
  for(const invalid of [
    {...backup({}),version:2}, {...backup({}),exportedAt:'bad'}, backup({'fl_food_2025-02-29':[]}),
    backup({foreign:[]}),backup({fl_recent:[{name:10}]}),backup({fl_goals:{goalHistory:[{date:'bad'}]}}),
    backup({fl_weight:[{date:'2024-01-01',weight:'100'}]}),backup({fl_food_2024_01_01:[]}),
    backup({fl_favorites:{name:'bad'}}),backup({fl_food_2024_01_01:[]}),backup({'fl_food_2024-01-01':[{name:'bad',calories:'100'}]})
  ]) {
    assert.throws(()=>data.restoreBackup(s,invalid));
    assert.deepEqual([...s.map],before);
  }
  const corrupt=storage({'fl_food_2026-12-31':'{broken'});
  assert.throws(()=>data.createBackup(corrupt));
  assert.equal(corrupt.getItem('fl_food_2026-12-31'),'{broken');
});
test('quota failure reserving recovery journal leaves existing records untouched', () => {
  const s=storage({...serializeRecords(fixtureRecords),other:'keep'}), before=[...s.map];
  const original=s.setItem; s.setItem=(key,value)=>{if(key===data.restoreJournalKey)throw Error('quota'); original(key,value)};
  assert.throws(()=>data.restoreBackup(s,backup({fl_recent:[]})),/reserve recovery space/);
  assert.deepEqual([...s.map],before);
});
test('failed mid-restore write rolls back exact original strings and preserves unrelated keys', () => {
  const s=storage({'fl_food_2024-02-29':' [ {"name":"Original","calories":0} ] ',fl_recent:'[]',other:'keep'});
  const before=Object.fromEntries(s.map), original=s.setItem;
  let fail=true;s.setItem=(key,value)=>{if(key==='fl_weight'&&fail){fail=false;throw Error('quota')}original(key,value)};
  assert.throws(()=>data.restoreBackup(s,backup(fixtureRecords)),/previous data was restored/);
  assert.deepEqual(Object.fromEntries(s.map),before);
  assert.equal(s.getItem(data.restoreJournalKey),null);
});
test('interrupted rollback retains journal and blocks reads/writes until recovery can finish', () => {
  const s=storage({'fl_food_2024-02-29':' [ {"name":"Original","calories":0} ] ',other:'keep'});
  const before=Object.fromEntries(s.map), original=s.setItem;
  let unavailable=false;
  s.setItem=(key,value)=>{if(key==='fl_weight')unavailable=true;if(unavailable)throw Error('storage unavailable');original(key,value)};
  assert.throws(()=>data.restoreBackup(s,backup(fixtureRecords)),error=>error.recoveryPending===true);
  assert.ok(s.getItem(data.restoreJournalKey));
  assert.throws(()=>data.read(s,'fl_food_2024-02-29',[]),/unfinished restore/);
  assert.throws(()=>data.write(s,'fl_recent',[]),/unfinished restore/);
  s.setItem=original;
  assert.equal(data.recoverRestore(s),true);
  assert.deepEqual(Object.fromEntries(s.map),before);
  assert.equal(data.recoverRestore(s),false);
});
test('recovery refuses invalid journal keys without touching unrelated records', () => {
  const s=storage({other:'keep',[data.restoreJournalKey]:JSON.stringify({version:1,before:[{key:'other',raw:null}]})});
  assert.throws(()=>data.recoverRestore(s),/invalid/);
  assert.equal(s.getItem('other'),'keep');
  assert.ok(s.getItem(data.restoreJournalKey));
});
test('CSV uses explicit dates and units, preserves zeros/blanks and escapes spreadsheet formulas and quoted text', () => {
  const extra=['=1+1','  +SUM(1)','\t@foo','-test','=HYPERLINK("x")','line\n"quote",comma'];
  const records={...fixtureRecords,'fl_food_2025-01-02':extra.map(name=>({name,protein:null,calories:0}))};
  const csv=data.foodCSV(backup(records));
  assert.match(csv,/^"date","entry_id","food","servings","protein_total_g","calories_total_kcal"/);
  assert.ok(csv.includes('"Legacy, ""meal""\nline","2","0","","",""'));
  assert.ok(csv.includes('"Half serving","0.5","5","50","10","100"'));
  for (const name of extra.slice(0,5)) assert.ok(csv.includes('"\''+name.replace(/"/g,'""')+'"'),name);
  assert.ok(csv.includes('"line\n""quote"",comma"'));
  assert.equal(data.weightCSV(backup(records)),'"date","weight_lb"\r\n"2026-12-31","171.5"\r\n');
});
