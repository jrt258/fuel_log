// Exercise actual inline app logic with a minimal DOM/storage and Chart.js test double.
// This is not a browser rendering test.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const core = require('../fuel-data.js');
const source = fs.readFileSync(new URL('../index.html', 'file://' + __filename), 'utf8').match(/<script>\s*([\s\S]*?)<\/script>/)[1];
function setup() {
  const date = core.localDateKey();
  const original = [{name:'<img onerror="evil()">',protein:0,calories:100},{name:'Legacy',protein:10,calories:50,qty:2}];
  const map = new Map([
    ['fl_food_'+date,JSON.stringify(original)],
    ['fl_recent', JSON.stringify([{name:'Zero',protein:0,calories:0}])],
    ['fl_goals',JSON.stringify({protein:150,calories:2200,weight:170})]
  ]);
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) {
      const classes = new Set();
      elements.set(id, {id, value:'', textContent:'', innerHTML:'', hidden:false, style:{}, validity:{badInput:false}, dataset:{},
        classList:{add:x=>classes.add(x),remove:x=>classes.delete(x),contains:x=>classes.has(x)},
        attributes:{}, setAttribute(k,v){this.attributes[k]=String(v)}, removeAttribute(k){delete this.attributes[k]}, addEventListener(){}, appendChild(){}, querySelectorAll(){return []}, focus(){}, getContext(){return {clearRect(){},fillText(){}}}});
    }
    return elements.get(id);
  };
  let fail = false, failRead = false;
  const charts = [];
  const sandbox = { FuelData:core, Date, Math,
    localStorage:{getItem(k){if(failRead)throw Error('read failure');return map.get(k)??null},setItem(k,v){if(fail)throw Error('quota');map.set(k,v)}},
    document:{getElementById:element,createElement:()=>element('created'),addEventListener(){},querySelectorAll(){return []},body:{appendChild(){}}},
    window:{confirm(){return true},addEventListener(){},scrollTo(){},matchMedia(){return {matches:false}}},
    Chart: class {constructor(ctx,config){charts.push(config)} destroy(){}}, setInterval(){},setTimeout(){},
  };
  vm.createContext(sandbox); vm.runInContext(source,sandbox);
  const run = s => vm.runInContext(s,sandbox);
  return {date,original,map,element,run,charts,failWrites:v=>fail=v,failReads:v=>failRead=v};
}
test('existing data, safe rendering, zero recents and missing macros', () => {
  const a=setup();
  assert.equal(a.map.get('fl_food_'+a.date),JSON.stringify(a.original));
  assert.match(a.element('food-list-card').innerHTML,/&lt;img/);
  assert.doesNotMatch(a.element('food-list-card').innerHTML,/<img/);
  a.run('selectRecent(0)');
  assert.equal(a.element('food-protein').value,0);
  assert.equal(a.element('food-calories').value,0);
  // Real DOM input values are strings.
  a.element('food-protein').value='0'; a.element('food-calories').value='0';
  a.run('addFood()');
  let saved=JSON.parse(a.map.get('fl_food_'+a.date));
  assert.equal(saved.length,3); assert.equal(saved[2].protein,0);
  a.run('renderIntakeChart()');
  assert.equal(a.charts.at(-1).data.datasets[0].data.at(-1),10);
  a.element('food-name').value='Unknown protein'; a.element('food-calories').value='200';
  a.run('addFood()');
  saved=JSON.parse(a.map.get('fl_food_'+a.date));
  assert.equal(saved[3].protein,null);
  a.run('renderIntakeChart()');
  assert.equal(a.charts.at(-1).data.datasets[0].data.at(-1),null);
  assert.match(a.element('food-list-card').innerHTML,/Protein unknown/);
  a.run('removeFood(foodLog[0].id)');
  const after=JSON.parse(a.map.get('fl_food_'+a.date));
  assert.equal(after.length,3); assert.equal(after[0].id,saved[1].id);
});
test('failed food writes and reads preserve existing data and input', () => {
  const a=setup(), key='fl_food_'+a.date, original=a.map.get(key);
  a.element('food-name').value='Draft'; a.element('food-protein').value='-1';
  a.run('addFood()');
  assert.match(a.element('food-error').textContent,/nonnegative/);
  a.element('food-protein').value='10';
  a.failWrites(true); a.run('addFood()');
  assert.equal(a.map.get(key),original); assert.equal(a.element('food-name').value,'Draft');
  assert.match(a.element('food-error').textContent,/not saved/);
  a.failWrites(false); a.failReads(true); a.run('addFood()');
  assert.equal(a.map.get(key),original);
  a.failReads(false); a.run('addFood()');
  assert.equal(JSON.parse(a.map.get(key)).length,3);
  a.map.set(key,'{corrupt'); a.element('food-name').value='Draft 2'; a.element('food-calories').value='100';
  a.run('addFood()'); assert.equal(a.map.get(key),'{corrupt');
});
test('weight and goal failures are not reported as saved', () => {
  const a=setup();
  a.element('weight-input').value='171.5'; a.failWrites(true); a.run('addWeight()');
  assert.equal(a.element('weight-input').value,'171.5'); assert.equal(a.map.has('fl_weight'),false);
  a.element('goal-protein').value='160'; a.run('saveGoals()');
  assert.equal(JSON.parse(a.map.get('fl_goals')).protein,150);
  assert.equal(a.element('saved-msg').classList.contains('show'),false);
  a.failWrites(false); a.run('addWeight();saveGoals()');
  assert.equal(JSON.parse(a.map.get('fl_weight'))[0].weight,171.5);
  assert.equal(JSON.parse(a.map.get('fl_goals')).protein,160);
});
test('midnight resume follows today while preserving historical selection', () => {
  const a=setup();
  a.run("lastToday = FuelData.shiftDate(todayKey(), -1); activeLogDate = lastToday; foodDateInput.value = lastToday; weightDateInput.value = lastToday; refreshToday()");
  assert.equal(a.element('food-date').value,a.date);
  assert.equal(a.element('weight-date').value,a.date);
  a.run("lastToday = FuelData.shiftDate(todayKey(), -1); activeLogDate = '2020-01-01'; foodDateInput.value = activeLogDate; refreshToday()");
  assert.equal(a.element('food-date').value,'2020-01-01');
});

test('Today shows two intake cards with selected date and safe target comparisons', () => {
  const a=setup();
  const html=a.element('metrics-grid').innerHTML;
  assert.ok(html.indexOf('Calories') < html.indexOf('Protein'));
  assert.doesNotMatch(html,/Weight/);
  assert.match(html,/2,050 kcal remaining/);
  assert.equal(a.element('day-title').textContent,'Today');
  assert.equal(a.element('log-date-badge').textContent,'2 items');
  assert.equal(a.element('next-day').disabled,true);
  assert.equal(a.element('return-today').hidden,true);
  a.run('goals.calories = 100; renderMetrics()');
  assert.match(a.element('metrics-grid').innerHTML,/50 kcal above target/);
  a.run('goals.calories = 0; renderMetrics()');
  assert.match(a.element('metrics-grid').innerHTML,/No target set/);
  assert.equal(a.element('food-form-card').hidden,true);
});
test('date arrows and calendar change totals and food log together, never select future', () => {
  const a=setup();
  const yesterday=core.shiftDate(a.date,-1);
  a.map.set('fl_food_'+yesterday,JSON.stringify([{name:'Yesterday',protein:0,calories:20}]));
  a.run('stepLogDate(-1)');
  assert.equal(a.element('food-date').value,yesterday);
  assert.match(a.element('food-list-card').innerHTML,/Yesterday/);
  assert.match(a.element('metrics-grid').innerHTML,/2,180 kcal remaining/);
  assert.match(a.element('metrics-grid').innerHTML,/current target/);
  assert.equal(a.element('log-date-badge').textContent,'1 item');
  assert.equal(a.element('next-day').disabled,false);
  assert.equal(a.element('return-today').hidden,false);
  a.run('stepLogDate(1)');
  assert.equal(a.element('food-date').value,a.date);
  assert.equal(a.run('stepLogDate(1)'),false);
  assert.equal(a.element('food-date').value,a.date);
  a.run("selectLogDate('2020-01-01')");
  assert.match(a.element('food-list-card').innerHTML,/No food logged/);
  assert.match(a.element('metrics-grid').innerHTML,/No food logged/);
  a.run('selectLogDate(todayKey())');
  assert.equal(a.element('day-title').textContent,'Today');
});
test('form toggle preserves draft, saves historical entry to correct day and closes only on success', () => {
  const a=setup();
  a.run('toggleFoodForm()');
  assert.equal(a.element('food-form-card').hidden,false);
  assert.equal(a.element('toggle-food').attributes['aria-expanded'],'true');
  a.element('food-name').value='Draft';
  a.run('toggleFoodForm();toggleFoodForm();stepLogDate(-1)');
  assert.equal(a.element('food-name').value,'Draft');
  a.element('food-protein').value='0';
  a.element('food-calories').value='100';
  a.failWrites(true);a.run('addFood()');
  assert.equal(a.element('food-form-card').hidden,false);
  a.failWrites(false);a.run('addFood()');
  assert.equal(a.element('food-form-card').hidden,true);
  assert.equal(JSON.parse(a.map.get('fl_food_'+core.shiftDate(a.date,-1)))[0].name,'Draft');
  assert.equal(JSON.parse(a.map.get('fl_food_'+a.date)).length,2);
});
test('Trends preserves chart controls, weight logging and Goals; returning retains log day', () => {
  const a=setup();
  a.run('stepLogDate(-1)');
  assert.equal(a.charts.length,0);
  a.run("switchSection('trends', document.getElementById('nav-trends'))");
  assert.equal(a.charts.length,2);
  a.run("switchTrend('weight')");
  assert.equal(a.element('trend-intake').hidden,true);
  assert.equal(a.element('trend-weight').hidden,false);
  a.element('weight-input').value='171'; a.run('addWeight()');
  assert.match(a.element('weight-summary').innerHTML,/171.0/);
  assert.match(a.element('weight-list-card').innerHTML,/171.0/);
  a.run("switchSection('goals', document.getElementById('nav-goals'))");
  assert.equal(a.element('goal-protein').value,150);
  a.run("switchSection('log', document.getElementById('nav-log'))");
  assert.equal(a.element('food-date').value,core.shiftDate(a.date,-1));
  assert.equal(a.element('nav-log').attributes['aria-current'],'page');
});
test('incomplete totals do not show a misleading remaining amount', () => {
  const a=setup();
  a.element('food-name').value='Missing protein';a.element('food-calories').value='20';
  a.run('addFood()');
  const html=a.element('metrics-grid').innerHTML;
  assert.match(html,/Incomplete total/);
  assert.doesNotMatch(html,/140 g remaining/);
  assert.match(html,/totals marked \+ are partial/);
});
test('recents and favorites quick-add one serving, undo only the latest food action', () => {
  const a=setup(), key='fl_food_'+a.date;
  assert.match(a.element('recents-list').innerHTML,/Log one serving of Zero/);
  a.run("toggleFavorite('recent',0)");
  assert.deepEqual(JSON.parse(a.map.get('fl_favorites')),[{name:'Zero',protein:0,calories:0}]);
  assert.equal(a.element('recents-panel').hidden,true);
  a.run("quickAdd('favorite',0);quickAdd('favorite',0)");
  assert.equal(JSON.parse(a.map.get(key)).length,4);
  assert.equal(JSON.parse(a.map.get(key))[3].qty,1);
  assert.equal(a.element('food-undo').hidden,false);
  a.run('undoFood();undoFood()');
  assert.equal(JSON.parse(a.map.get(key)).length,3);
  assert.equal(a.element('food-undo').hidden,true);
  a.run("toggleFavorite('favorite',0)");
  assert.deepEqual(JSON.parse(a.map.get('fl_favorites')),[]);
  assert.equal(JSON.parse(a.map.get(key)).length,3);
});
test('adjust portions, preview totals, save favorite and edit without rewriting the favorite', () => {
  const a=setup(), key='fl_food_'+a.date;
  a.run("prepareQuick('recent',0)");
  a.element('food-name').value='Lunch';a.element('food-protein').value='20';a.element('food-calories').value='160';
  a.element('qty-input').value='1.5';a.element('save-favorite').checked=true;
  a.run('updatePortionPreview()');
  assert.match(a.element('portion-preview').textContent,/240 kcal · 30g protein/);
  a.run('addFood()');
  const before=JSON.parse(a.map.get(key))[2];
  assert.deepEqual([before.qty,before.protein,before.calories,before.perProtein],[1.5,30,240,20]);
  a.run('editFood(foodLog[2].id)');
  assert.equal(a.element('food-protein').value,20);
  assert.equal(a.run('stepLogDate(-1)'),false);
  a.element('qty-input').value='0.5';a.run('addFood()');
  const after=JSON.parse(a.map.get(key))[2];
  assert.deepEqual([after.id,after.protein,after.calories],[before.id,10,80]);
  assert.deepEqual(JSON.parse(a.map.get('fl_favorites')),[{name:'Lunch',protein:20,calories:160}]);
  a.run('undoFood()');assert.deepEqual(JSON.parse(a.map.get(key))[2],before);
});
test('historical repeat copies exact totals into Today and deletion undo restores original order', () => {
  const a=setup(), key='fl_food_'+a.date, past=core.shiftDate(a.date,-1), pastKey='fl_food_'+past;
  const original=[{name:'Old',qty:3,protein:null,calories:100},{name:'Other',protein:0,calories:0}];
  a.map.set(pastKey,JSON.stringify(original));
  a.run('stepLogDate(-1);repeatFood(foodLog[0].id)');
  assert.equal(a.map.get(pastKey),JSON.stringify(original));
  const copy=JSON.parse(a.map.get(key))[2];
  assert.deepEqual([copy.name,copy.qty,copy.protein,copy.calories],['Old',3,null,100]);
  a.run('undoFood()');assert.equal(JSON.parse(a.map.get(key)).length,2);
  const migrated=core.migrateFoodLog(original,past);
  a.run('removeFood(foodLog[0].id)');
  assert.equal(JSON.parse(a.map.get(pastKey)).length,1);
  a.run('selectLogDate(todayKey());undoFood()');
  assert.deepEqual(JSON.parse(a.map.get(pastKey)),migrated);
});
test('failed edits, quick-add, favorites and undo do not claim a successful write', () => {
  const a=setup(), key='fl_food_'+a.date, old=a.map.get(key);
  a.failWrites(true);a.run("quickAdd('recent',0);toggleFavorite('recent',0)");
  assert.equal(a.map.get(key),old);assert.equal(a.map.has('fl_favorites'),false);
  assert.equal(a.run('undoAction'),null);
  a.run('editFood(foodLog[1].id)');a.element('qty-input').value='0.5';a.run('addFood()');
  assert.equal(a.map.get(key),old);assert.equal(a.element('food-form-card').hidden,false);
  a.failWrites(false);a.run('addFood()');const saved=a.map.get(key);
  a.failWrites(true);a.run('undoFood()');assert.equal(a.map.get(key),saved);
  assert.equal(a.element('food-undo').hidden,false);
  a.failWrites(false);a.run('undoFood()');
  assert.deepEqual(JSON.parse(a.map.get(key)),core.migrateFoodLog(a.original,a.date));
});
test('legacy name-only edit preserves historical totals and undo restores the snapshot', () => {
  const a=setup(),key='fl_food_'+a.date;
  a.run('editFood(foodLog[1].id)');a.element('food-name').value='Renamed';a.run('addFood()');
  const entry=JSON.parse(a.map.get(key))[1];
  assert.deepEqual([entry.name,entry.protein,entry.calories,entry.qty],['Renamed',10,50,2]);
  a.run('undoFood()');assert.deepEqual(JSON.parse(a.map.get(key)),core.migrateFoodLog(a.original,a.date));
});
test('goal saves atomically begin history and historical chart targets are not fabricated', () => {
  const a=setup(), old=a.map.get('fl_goals');
  a.run('renderIntakeChart()');
  assert.equal(a.charts.at(-1).data.datasets.length,2);
  a.run('loadGoalsForm()');a.failWrites(true);a.run('saveGoals()');
  assert.equal(a.map.get('fl_goals'),old);
  a.failWrites(false);a.run('saveGoals()');
  const history=JSON.parse(a.map.get('fl_goals')).goalHistory;
  assert.deepEqual(history,[{date:a.date,protein:150,calories:2200,weight:170}]);
  a.run('renderIntakeChart()');
  const target=a.charts.at(-1).data.datasets.find(d=>d.label==='Recorded protein target');
  assert.deepEqual(Array.from(target.data),[null,null,null,null,null,null,150]);
  assert.equal(a.charts.at(-1).data.labels.at(-1),'Today*');
  a.element('goal-protein').value='160';a.run('saveGoals()');
  assert.deepEqual(JSON.parse(a.map.get('fl_goals')).goalHistory,[{date:a.date,protein:160,calories:2200,weight:170}]);
});
test('trend adapter uses live local logs and distinguishes unreadable data from unlogged days', () => {
  const a=setup(), yesterday=core.shiftDate(a.date,-1);
  a.map.set('fl_food_'+yesterday,'{broken');
  const r=a.run("getTrendData('7D')");
  assert.equal(r.summary.intake.loggedDays,1);
  assert.equal(r.summary.intake.unreadableDays,1);
  assert.equal(r.summary.intake.unloggedDays,5);
  assert.deepEqual(r.summary.intake.protein,{value:10,knownDays:1,unknownDays:0});
  assert.equal(r.weightDataAvailable,true);
  a.map.set('fl_weight','{broken');a.map.set('fl_goals','{broken');
  const failed=a.run("getTrendData('7D')");
  assert.equal(failed.weightDataAvailable,false);assert.equal(failed.goalHistoryAvailable,false);
  assert.equal(a.map.get('fl_food_'+yesterday),'{broken');
});
