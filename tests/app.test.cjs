// Exercise actual inline app logic with a minimal DOM/storage and Chart.js test double.
// This is not a browser rendering test.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const core = require('../fuel-data.js');
const source = fs.readFileSync(new URL('../index.html', 'file://' + __filename), 'utf8').match(/<script>\s*([\s\S]*?)<\/script>/)[1];
function setup({ dark=false, chartAvailable=true, initial={}, confirm=true } = {}) {
  const date = core.localDateKey();
  const original = [{name:'<img onerror="evil()">',protein:0,calories:100},{name:'Legacy',protein:10,calories:50,qty:2}];
  const map = new Map([
    ['fl_food_'+date,JSON.stringify(original)],
    ['fl_recent', JSON.stringify([{name:'Zero',protein:0,calories:0}])],
    ['fl_goals',JSON.stringify({protein:150,calories:2200,weight:170})]
  ]);
  for (const [key,value] of Object.entries(initial)) map.set(key,value);
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) {
      const classes = new Set();
      elements.set(id, {id, value:'', textContent:'', innerHTML:'', hidden:false, style:{}, validity:{badInput:false}, dataset:{},
        classList:{add:x=>classes.add(x),remove:x=>classes.delete(x),contains:x=>classes.has(x)},
        attributes:{}, listeners:{}, setAttribute(k,v){this.attributes[k]=String(v)}, removeAttribute(k){delete this.attributes[k]}, addEventListener(k,fn){this.listeners[k]=fn}, appendChild(){}, insertBefore(child,ref){this.lastInsertion=[child.id,ref.id]}, querySelectorAll(){return []}, focus(){this.focused=true}, getContext(){return {id,clearRect(){},fillText(){}}}});
    }
    return elements.get(id);
  };
  let fail = false, failRead = false;
  const charts = [];
  const sandbox = { FuelData:core, Date, Math,
    localStorage:{get length(){return map.size},key(i){return Array.from(map.keys())[i]??null},getItem(k){if(failRead)throw Error('read failure');return map.get(k)??null},setItem(k,v){if(fail)throw Error('quota');map.set(k,String(v))},removeItem(k){if(fail)throw Error('quota');map.delete(k)}},
    document:{getElementById:element,createElement:()=>element('created'),addEventListener(){},querySelectorAll(){return []},body:{appendChild(){}}},
    window:{confirm(message){return typeof confirm === 'function' ? confirm(message) : confirm},addEventListener(){},scrollTo(){},matchMedia(){return {matches:dark}}},
    Chart: chartAvailable ? class {constructor(ctx,config){config.canvasId=ctx.id;charts.push(config);this.config=config} destroy(){this.config.destroyed=true}} : undefined, setInterval(){},setTimeout(){},
  };
  vm.createContext(sandbox); vm.runInContext(source,sandbox);
  const run = s => vm.runInContext(s,sandbox);
  return {date,original,map,element,run,charts,chartFor:id=>charts.filter(c=>c.canvasId===id+'Chart').at(-1),failWrites:v=>fail=v,failReads:v=>failRead=v};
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
  a.run('renderTrends()');
  assert.equal(a.chartFor('protein').data.datasets[0].data.at(-1),10);
  a.element('food-name').value='Unknown protein'; a.element('food-calories').value='200';
  a.run('addFood()');
  saved=JSON.parse(a.map.get('fl_food_'+a.date));
  assert.equal(saved[3].protein,null);
  a.run('renderTrends()');
  assert.equal(a.run('trendData.intake.at(-1).protein.value'),null);
  assert.match(a.element('trend-protein-status').textContent,/No known protein/);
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
  assert.match(a.element('metrics-grid').innerHTML,/No target recorded/);
  assert.doesNotMatch(a.element('metrics-grid').innerHTML,/current target|2,180 kcal remaining|role="progressbar"/);
  assert.equal(a.element('log-date-badge').textContent,'1 item');
  assert.equal(a.element('next-day').disabled,false);
  assert.equal(a.element('return-today').hidden,false);
  a.run('stepLogDate(1)');
  assert.equal(a.element('food-date').value,a.date);
  assert.equal(a.run('stepLogDate(1)'),false);
  assert.equal(a.element('food-date').value,a.date);
  a.run("selectLogDate('2020-01-01')");
  assert.match(a.element('food-list-card').innerHTML,/No food logged/);
  assert.match(a.element('metrics-grid').innerHTML,/No target recorded/);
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
  a.run('openWeightLog()');
  assert.equal(a.element('weight-management').open,true);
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
  assert.match(a.element('portion-preview').textContent,/240 kcal · 30 g protein/);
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
  a.run('renderTrends()');
  assert.equal(a.chartFor('protein').data.datasets.length,1);
  a.run('loadGoalsForm()');a.failWrites(true);a.run('saveGoals()');
  assert.equal(a.map.get('fl_goals'),old);
  a.failWrites(false);a.run('saveGoals()');
  const history=JSON.parse(a.map.get('fl_goals')).goalHistory;
  assert.deepEqual(history,[{date:a.date,protein:150,calories:2200,weight:170}]);
  a.run('renderTrends()');
  const target=a.chartFor('protein').data.datasets.find(d=>d.label==='Recorded target');
  assert.deepEqual(Array.from(target.data),[null,null,null,null,null,null,150]);
  assert.match(a.chartFor('protein').data.labels.at(-1),/\*$/);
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

test('shared selector renders separate zero-based bars and weight charts from aggregation in every range', () => {
  const a=setup();
  const yesterday=core.shiftDate(a.date,-1);
  a.map.set('fl_food_'+yesterday,JSON.stringify([{name:'Zero',protein:0,calories:0}]));
  a.map.set('fl_weight',JSON.stringify([{date:yesterday,weight:170}]));
  a.run("switchSection('trends', document.getElementById('nav-trends'))");
  for (const range of ['7D','1M','3M','6M','1Y']) {
    a.run(`setTrendRange('${range}')`);
    const data=a.run('trendData');
    assert.equal(data.range,range);
    for(const key of ['calories','protein']) {
      const c=a.chartFor(key);
      assert.equal(c.type,'bar');assert.equal(c.options.scales.y.beginAtZero,true);
      assert.deepEqual(Object.keys(c.options.scales),['x','y']);
      assert.equal(c.data.labels.length,data.intake.length);
      assert.deepEqual(Array.from(c.data.datasets[0].data),Array.from(data.intake,b=>b[key].value));
    }
    const w=a.chartFor('weight');
    assert.equal(w.type,'line');assert.equal(w.data.labels.length,data.weight.length);
    assert.equal(w.data.datasets[0].tension,0);assert.equal(w.data.datasets[0].spanGaps,false);
    assert.equal(a.element('trend-range-'+range).attributes['aria-pressed'],'true');
  }
  assert.ok(a.chartFor('calories').data.labels.length<=13);
});
test('calendar period arrows are contiguous, reversible, and cannot navigate to future', () => {
  const a=setup();
  a.run("renderTrends();setTrendRange('1M')");
  const current=a.run('trendData.end'), start=a.run('trendData.start');
  a.run('stepTrendPeriod(-1)');
  assert.equal(a.run('trendData.end'),core.shiftDate(start,-1));
  const prior=a.run('trendData.end');a.run('stepTrendPeriod(-1);stepTrendPeriod(1)');
  assert.equal(a.run('trendData.end'),prior);
  a.run('stepTrendPeriod(1);stepTrendPeriod(1)');
  assert.equal(a.run('trendData.end'),current);
  assert.equal(a.element('trend-next').disabled,true);
  a.run('stepTrendPeriod(-1);returnLatestTrend()');
  assert.equal(a.run('trendData.end'),current);
  assert.equal(a.element('trend-latest').hidden,true);
});
test('missing, explicit zero and potentially incomplete today remain visually distinct', () => {
  const a=setup(), yesterday=core.shiftDate(a.date,-1);
  a.map.set('fl_food_'+yesterday,JSON.stringify([{name:'Zero',protein:0,calories:0}]));
  a.run('renderTrends()');
  const c=a.chartFor('calories');
  assert.deepEqual(Array.from(c.data.datasets[0].data),[null,null,null,null,null,0,150]);
  assert.deepEqual(Array.from(c.data.datasets.find(d=>d.label==='Recorded zero').data),[null,null,null,null,null,0,null]);
  assert.notEqual(c.data.datasets[0].backgroundColor.at(-1),c.data.datasets[0].backgroundColor.at(-2));
  assert.match(a.element('trend-explainer').textContent,/today, which may be incomplete/);
  assert.match(a.element('trend-calories-coverage').textContent,/2 of 7 days/);
  a.run("inspectTrend('calories',0)");
  assert.match(a.element('trend-calories-inspect').innerHTML,/No log/);
  a.run("inspectTrend('calories',5)");
  assert.match(a.element('trend-calories-inspect').innerHTML,/0 kcal/);
  a.run("inspectTrend('calories',6)");
  assert.match(a.element('trend-calories-inspect').innerHTML,/may be incomplete/);
});
test('short weight charts show original measurements as dots plus rolling averages, long ranges show true means', () => {
  const a=setup(), yesterday=core.shiftDate(a.date,-1), older=core.shiftDate(a.date,-8);
  a.map.set('fl_weight',JSON.stringify([{date:older,weight:180},{date:yesterday,weight:170},{date:yesterday,weight:172}]));
  a.run('renderTrends()');
  let c=a.chartFor('weight');
  const dots=c.data.datasets.find(d=>d.label==='Weigh-in'), rolling=c.data.datasets.find(d=>d.label==='7-day rolling average');
  assert.equal(dots.showLine,false);assert.deepEqual(Array.from(dots.data,p=>p.y),[170,172]);
  assert.deepEqual(Array.from(rolling.data),Array.from(a.run('trendData.weight'),b=>b.rolling.value));
  assert.equal(rolling.tension,0);assert.equal(rolling.spanGaps,false);
  a.run("inspectTrend('weight',5)");
  assert.match(a.element('trend-weight-inspect').innerHTML,/Recorded weigh-ins: 170 lb, 172 lb/);
  a.run("setTrendRange('3M')");
  c=a.chartFor('weight');
  assert.equal(c.data.datasets[0].label,'Mean weight');
  assert.deepEqual(Array.from(c.data.datasets[0].data),Array.from(a.run('trendData.weight'),b=>b.value));
});
test('only known constant bucket target appears; user can inspect and jump to the daily log', () => {
  const a=setup(), yesterday=core.shiftDate(a.date,-1);
  a.map.set('fl_goals',JSON.stringify({protein:150,calories:2200,weight:170,goalHistory:[{date:yesterday,protein:150,calories:2200,weight:170}]}));
  a.run("switchSection('trends',document.getElementById('nav-trends'))");
  const c=a.chartFor('calories'), target=c.data.datasets.find(d=>d.label==='Recorded target');
  assert.deepEqual(Array.from(target.data),[null,null,null,null,null,2200,2200]);
  assert.equal(target.spanGaps,false);
  // Exercise the actual Chart.js click callback with a category coordinate.
  c.options.onClick({x:50,y:50},[],{chartArea:{left:0,right:100,top:0,bottom:100},scales:{x:{getValueForPixel:()=>5}}});
  assert.match(a.element('trend-calories-inspect').innerHTML,/Open daily log/);
  assert.match(a.element('trend-calories-inspect').innerHTML,/Recorded target: 2,200 kcal/);
  a.run(`openTrendDay('${yesterday}')`);
  assert.equal(a.element('food-date').value,yesterday);
  assert.equal(a.element('nav-log').attributes['aria-current'],'page');
  assert.equal(c.destroyed,true);
});
test('data details work without Chart.js; empty and unreadable charts have explicit states', () => {
  const a=setup({chartAvailable:false});
  a.map.set('fl_weight','{broken');
  a.run('renderTrends()');
  assert.equal(a.element('trend-calories-plot').hidden,true);
  assert.match(a.element('trend-calories-status').textContent,/Chart unavailable/);
  assert.match(a.element('trend-calories-rows').innerHTML,/150 kcal/);
  assert.match(a.element('trend-weight-status').textContent,/unavailable/);
  a.run("inspectTrend('calories',6,true)");
  assert.match(a.element('trend-calories-inspect').innerHTML,/150 kcal/);
  a.run("closeTrendInspect('calories')");
  assert.equal(a.element('trend-calories-inspect').hidden,true);
});
test('dark mode uses distinct readable metric colors; adding weight redraws without losing selected range', () => {
  const a=setup({dark:true});
  a.run("switchSection('trends',document.getElementById('nav-trends'));setTrendRange('6M')");
  assert.match(a.chartFor('calories').data.datasets[0].backgroundColor.at(-1),/^#5498e8/);
  assert.match(a.chartFor('protein').data.datasets[0].backgroundColor.at(-1),/^#2bc492/);
  a.element('weight-input').value='172';a.run('openWeightLog();addWeight()');
  assert.equal(a.run('trendRange'),'6M');
  assert.equal(a.chartFor('weight').data.datasets[0].borderColor,'#e09a2a');
  assert.equal(a.chartFor('weight').data.datasets[0].data.at(-1),172);
  assert.match(a.element('weight-list-card').innerHTML,/172.0/);
});
test('backup preview rejects invalid files and confirmation cancel leaves browser records untouched', async () => {
  const a=setup({confirm:false});
  const before=Object.fromEntries(a.map);
  await a.run("previewBackup({size:3,text:async()=>'{x}'})");
  assert.equal(a.element('restore-button').disabled,true);
  assert.match(a.element('data-status').textContent,/Nothing has been changed/);
  await a.run("previewBackup({size:100,text:async()=>JSON.stringify({format:'FuelLog',version:1,exportedAt:new Date().toISOString(),records:{fl_recent:[]}})})");
  assert.equal(a.element('restore-button').disabled,false);
  assert.match(a.element('restore-preview').textContent,/0 food entries/);
  assert.equal(a.run('confirmRestore()'),false);
  assert.deepEqual(Object.fromEntries(a.map),before);
});
test('successful restore refreshes UI, history, goals, recents, favorites and clears old undo', async () => {
  const a=setup();
  a.run("quickAdd('recent',0)");
  assert.notEqual(a.run('undoAction'),null);
  await a.run(`previewBackup({size:100,text:async()=>JSON.stringify({format:'FuelLog',version:1,exportedAt:new Date().toISOString(),records:{['fl_food_'+todayKey()]:[{name:'Restored',protein:0,calories:42}],fl_weight:[{date:todayKey(),weight:173}],fl_goals:{protein:90,calories:2000,weight:170},fl_recent:[{name:'New recent',protein:1,calories:2}],fl_favorites:[{name:'New favorite',protein:2,calories:3}]}})})`);
  assert.equal(a.run('confirmRestore()'),true);
  assert.match(a.element('data-status').textContent,/Backup restored/);
  assert.match(a.element('food-list-card').innerHTML,/Restored/);
  assert.match(a.element('metrics-grid').innerHTML,/1,958 kcal remaining/);
  assert.match(a.element('weight-list-card').innerHTML,/173.0/);
  assert.match(a.element('favorites-list').innerHTML,/New favorite/);
  assert.match(a.element('recents-list').innerHTML,/New recent/);
  assert.equal(a.run('undoAction'),null);
  assert.equal(a.element('restore-button').disabled,true);
  assert.equal(a.map.has(core.restoreJournalKey),false);
});
test('restore write failure leaves previous records and preview available for retry', async () => {
  const a=setup(), before=Object.fromEntries(a.map);
  await a.run("previewBackup({size:100,text:async()=>JSON.stringify({format:'FuelLog',version:1,exportedAt:new Date().toISOString(),records:{fl_recent:[]}})})");
  a.failWrites(true);
  assert.equal(a.run('confirmRestore()'),false);
  assert.match(a.element('data-status').textContent,/not changed/);
  assert.equal(a.element('restore-button').disabled,false);
  assert.deepEqual(Object.fromEntries(a.map),before);
  a.failWrites(false);
  assert.equal(a.run('confirmRestore()'),true);
});
test('startup completes pending recovery before exposing food data', () => {
  const date=core.localDateKey(), key='fl_food_'+date;
  const raw=JSON.stringify([{name:'Recovered',protein:1,calories:2}]);
  const a=setup({initial:{[key]:'[]',[core.restoreJournalKey]:JSON.stringify({version:1,before:[{key,raw}]})}});
  assert.equal(a.map.get(key),raw);
  assert.equal(a.map.has(core.restoreJournalKey),false);
  assert.match(a.element('food-list-card').innerHTML,/Recovered/);
});


test('daily cards use effective recorded goals, including progress, not the newest goals', () => {
  const today=core.localDateKey(), yesterday=core.shiftDate(today,-1), start=core.shiftDate(today,-3);
  const history=[{date:start,calories:2000,protein:100,weight:170},{date:today,calories:2500,protein:160,weight:170}];
  const recorded=JSON.stringify({...history.at(-1),goalHistory:history});
  const pastFood=JSON.stringify([{name:'Meal',calories:1000,protein:25}]);
  const a=setup({initial:{fl_goals:recorded,['fl_food_'+yesterday]:pastFood}});
  assert.match(a.element('metrics-grid').innerHTML,/of 2,500 kcal target/);
  a.run('stepLogDate(-1)');
  const html=a.element('metrics-grid').innerHTML;
  assert.match(html,/of 2,000 kcal target/);
  assert.match(html,/1,000 kcal remaining/);
  assert.match(html,/of 100 g target/);
  assert.match(html,/75 g remaining/);
  assert.match(html,/aria-valuenow="50"/);
  assert.match(html,/aria-valuenow="25"/);
  assert.doesNotMatch(html,/current target|2,500 kcal|160 g target/);
  // The date before the first snapshot has no known comparison.
  a.run(`selectLogDate('${core.shiftDate(start,-1)}')`);
  assert.match(a.element('metrics-grid').innerHTML,/No target recorded/);
  assert.doesNotMatch(a.element('metrics-grid').innerHTML,/remaining|above target|role="progressbar"/);
  // Browsing does not migrate or rewrite the food or goal records.
  assert.equal(a.map.get('fl_goals'),recorded);
  assert.equal(a.map.get('fl_food_'+yesterday),pastFood);
  // New goal save cannot rewrite the earlier day's comparison.
  a.run('loadGoalsForm()'); a.element('goal-calories').value='2600'; a.run('saveGoals()');
  a.run('selectLogDate(todayKey())');
  assert.match(a.element('metrics-grid').innerHTML,/of 2,600 kcal target/);
  a.run('stepLogDate(-1)');
  assert.match(a.element('metrics-grid').innerHTML,/of 2,000 kcal target/);
  assert.equal(a.run("getTrendData('7D').intake.at(-2).goals.calories.value"),2000);
});

test('a recorded unset target is distinct from a day without history', () => {
  const today=core.localDateKey(), yesterday=core.shiftDate(today,-1);
  const a=setup({initial:{fl_goals:JSON.stringify({calories:2200,protein:150,weight:170,goalHistory:[{date:yesterday,calories:0,protein:100,weight:170},{date:today,calories:2200,protein:150,weight:170}]})}});
  a.run('stepLogDate(-1)');
  const html=a.element('metrics-grid').innerHTML;
  assert.match(html,/No target set/);
  assert.match(html,/of 100 g target/);
  assert.doesNotMatch(html,/No target recorded|of 2,200 kcal target/);
  a.run('stepLogDate(-1)');
  assert.match(a.element('metrics-grid').innerHTML,/No target recorded/);
});

test('legacy goals remain visible today without fabricating a dated history', () => {
  const a=setup(), saved=a.map.get('fl_goals');
  assert.match(a.element('metrics-grid').innerHTML,/of 2,200 kcal target/);
  a.run('stepLogDate(-1)');
  assert.match(a.element('metrics-grid').innerHTML,/No target recorded/);
  a.run('selectLogDate(todayKey())');
  assert.match(a.element('metrics-grid').innerHTML,/of 2,200 kcal target/);
  assert.equal(a.map.get('fl_goals'),saved);
});

test('food action rows expand one at a time, close on second tap, and reset when changing days', () => {
  const a=setup();
  const html=a.element('food-list-card').innerHTML;
  assert.match(html,/id="food-menu-0"[^>]*aria-expanded="false" aria-controls="food-actions-0"/);
  assert.match(html,/id="food-actions-0" hidden/);
  assert.doesNotMatch(html,/<details/);
  assert.match(html,/<\/button>\s*<\/div>\s*<div class="food-actions" id="food-actions-0" hidden>/);
  a.run('toggleFoodMenu(0)');
  assert.equal(a.element('food-menu-0').attributes['aria-expanded'],'true');
  assert.equal(a.element('food-actions-0').hidden,false);
  a.run('toggleFoodMenu(1)');
  assert.equal(a.element('food-menu-0').attributes['aria-expanded'],'false');
  assert.equal(a.element('food-actions-0').hidden,true);
  assert.equal(a.element('food-menu-1').attributes['aria-expanded'],'true');
  assert.equal(a.element('food-actions-1').hidden,false);
  a.run('toggleFoodMenu(1)');
  assert.equal(a.element('food-actions-1').hidden,true);
  a.run('toggleFoodMenu(0);stepLogDate(-1)');
  assert.equal(a.run('openFoodMenuIndex'),null);
  assert.equal(a.element('food-actions-0').hidden,true);
  a.run('selectLogDate(todayKey());toggleFoodMenu(0);editFood(foodLog[0].id)');
  assert.equal(a.run('openFoodMenuIndex'),null);
  assert.equal(a.element('food-form-card').hidden,false);
});

test('recent and favorite cards share consistent, safe contents and the new action labels', () => {
  const a=setup({initial:{fl_recent:JSON.stringify([{name:'Yogurt',calories:130,protein:22},{name:'Long <food> name with many words',calories:420,protein:null}]),fl_favorites:JSON.stringify([{name:'Favorite',calories:0,protein:0}])}});
  const recent=a.element('recents-list').innerHTML, favorites=a.element('favorites-list').innerHTML;
  for(const html of [recent,favorites]) {
    assert.match(html,/class="quick-content"/);
    assert.match(html,/class="quick-plus" aria-hidden="true"><svg/);
    assert.match(html,/class="quick-tools"/);
  }
  assert.match(recent,/130 kcal · 22 g protein/);
  assert.match(recent,/420 kcal · Protein unknown/);
  assert.match(recent,/Long &lt;food&gt; name/);
  assert.doesNotMatch(recent,/<food>/);
  assert.match(favorites,/0 kcal · 0 g protein/);
  assert.equal(a.element('toggle-food-label').textContent,'Log New Food');
  a.run('toggleFoodForm();toggleFoodForm()');
  assert.equal(a.element('toggle-food-label').textContent,'Log New Food');
  a.run("quickAdd('recent',0)");
  assert.equal(a.element('food-undo').hidden,false);
  a.run('dismissUndo()');
  assert.equal(a.element('food-undo').hidden,true);
  assert.equal(a.run('undoAction'),null);
  assert.match(a.element('food-list-card').innerHTML,/130 kcal · 22 g protein/);
});

test('repeated quick-adds retain exact visible card order while persisted recents update for the next visit', () => {
  const original=[{name:'First',calories:11,protein:1},{name:'Second',calories:22,protein:2},{name:'Third',calories:33,protein:3}];
  const a=setup({initial:{fl_recent:JSON.stringify(original)}}), key='fl_food_'+a.date;
  const html=a.element('recents-list').innerHTML;
  a.run("quickAdd('recent',2);quickAdd('recent',2);quickAdd('recent',1)");
  assert.equal(a.element('recents-list').innerHTML,html);
  assert.deepEqual(Array.from(a.run('quickLists.recent'),x=>x.name),['First','Second','Third']);
  assert.deepEqual(JSON.parse(a.map.get(key)).slice(-3).map(x=>x.name),['Third','Third','Second']);
  assert.deepEqual(JSON.parse(a.map.get('fl_recent')).map(x=>x.name),['Second','Third','First']);
  a.run('undoFood()');
  assert.equal(a.element('recents-list').innerHTML,html);
  assert.deepEqual(JSON.parse(a.map.get(key)).slice(-2).map(x=>x.name),['Third','Third']);
  a.run("switchSection('goals',document.getElementById('nav-goals'));switchSection('log',document.getElementById('nav-log'))");
  assert.deepEqual(Array.from(a.run('quickLists.recent'),x=>x.name),['Second','Third','First']);
});

test('historical logging context appears near the add action and adjustment keeps its explicit date', () => {
  const a=setup(), past=core.shiftDate(a.date,-1);
  assert.equal(a.element('logging-date-context').hidden,true);
  a.run('stepLogDate(-1)');
  assert.equal(a.element('logging-date-context').hidden,false);
  assert.match(a.element('logging-date-label').textContent,/Logging to /);
  assert.equal(a.element('return-today').hidden,false);
  a.run("prepareQuick('recent',0)");
  assert.equal(a.element('food-form-title').textContent,'Adjust serving');
  assert.deepEqual(a.element('food-log-form').lastInsertion,['food-portion-field','food-nutrition-fields']);
  assert.match(a.element('food-form-context').textContent,/Adding to /);
  assert.equal(a.element('qty-input').focused,true);
  a.element('qty-input').value='0.5';
  a.run('addFood()');
  assert.deepEqual(a.element('food-log-form').lastInsertion,['food-nutrition-fields','food-portion-field']);
  assert.equal(JSON.parse(a.map.get('fl_food_'+past))[0].qty,.5);
  assert.equal(JSON.parse(a.map.get('fl_food_'+a.date)).length,2);
  a.run('selectLogDate(todayKey())');
  assert.equal(a.element('logging-date-context').hidden,true);
  assert.equal(a.element('food-form-context').textContent,'Adding to today');
});

test('midnight preserves an in-progress food or weight draft on its original date', () => {
  const a=setup(), past=core.shiftDate(a.date,-1);
  a.run('toggleFoodForm()');
  a.element('food-name').value='Late meal'; a.element('food-calories').value='12';
  a.element('weight-input').value='173';
  a.run("lastToday = FuelData.shiftDate(todayKey(),-1); activeLogDate = lastToday; foodDateInput.value = lastToday; weightDateInput.value = lastToday; refreshToday()");
  assert.equal(a.element('food-date').value,past);
  assert.equal(a.element('weight-date').value,past);
  assert.equal(a.element('logging-date-context').hidden,false);
  a.run('addFood();addWeight()');
  assert.equal(JSON.parse(a.map.get('fl_food_'+past))[0].name,'Late meal');
  assert.deepEqual(JSON.parse(a.map.get('fl_weight')),[{date:past,weight:173}]);
});

test('local suggestions match name prefixes, deduplicate exact templates, preserve unknowns, and only add on submit', () => {
  const fav={name:'Greek yogurt',calories:110,protein:0}, pastFood={name:'Berry Greek yogurt',calories:200,protein:22};
  const extra={name:'Greek <yogurt>',calories:null,protein:12};
  const a=setup({initial:{fl_favorites:JSON.stringify([fav]),fl_recent:JSON.stringify([pastFood,fav,extra])}}), key='fl_food_'+a.date;
  a.run('toggleFoodForm()');
  a.element('food-name').value='  GREEK  ';
  a.element('food-name').listeners.input();
  assert.equal(a.element('food-suggestions').hidden,false);
  assert.deepEqual(Array.from(a.run('foodSuggestions'),x=>x.template.name),['Greek yogurt','Greek <yogurt>','Berry Greek yogurt']);
  const html=a.element('food-suggestions-list').innerHTML;
  assert.match(html,/Greek &lt;yogurt&gt;/);
  assert.doesNotMatch(html,/<yogurt>/);
  assert.match(html,/Calories unknown · 12 g protein · Recent/);
  a.run('chooseFoodSuggestion(1)');
  assert.equal(a.element('food-suggestions').hidden,true);
  assert.equal(a.element('food-form-title').textContent,'Adjust serving');
  assert.equal(a.element('food-calories').value,'');
  assert.equal(a.element('food-protein').value,12);
  assert.equal(JSON.parse(a.map.get(key)).length,2);
  a.run('addFood()');
  assert.equal(JSON.parse(a.map.get(key)).at(-1).calories,null);
  assert.equal(JSON.parse(a.map.get(key)).at(-1).protein,12);
});

test('suggestions respect overwrite cancellation and stay out of editing modes', () => {
  const a=setup({confirm:false});
  a.run('toggleFoodForm()');
  a.element('food-name').value='zero'; a.element('food-calories').value='77';
  a.run('renderFoodSuggestions();chooseFoodSuggestion(0)');
  assert.equal(a.element('food-calories').value,'77');
  assert.equal(a.run('adjustedTemplate'),null);
  a.run('cancelFoodForm();editFood(foodLog[1].id)');
  a.element('food-name').value='zero'; a.run('renderFoodSuggestions()');
  assert.equal(a.element('food-suggestions').hidden,true);
  assert.equal(a.run('foodSuggestions.length'),0);
});

test('favorite definition editing preserves historical foods, recents, other favorites, and the previous food undo', () => {
  const original=[{name:'Favorite',calories:111,protein:8},{name:'Other',calories:60,protein:0}];
  const a=setup({initial:{fl_favorites:JSON.stringify(original),fl_recent:JSON.stringify([{name:'Favorite',calories:111,protein:8}])}});
  const key='fl_food_'+a.date, date=core.shiftDate(a.date,-1), pastKey='fl_food_'+date;
  a.map.set(pastKey,JSON.stringify([{name:'Favorite',calories:111,protein:8}]));
  a.run("quickAdd('favorite',0)");
  const historical=a.map.get(pastKey), loggedToday=a.map.get(key), recents=a.map.get('fl_recent');
  a.run("stepLogDate(-1);prepareQuick('favorite',0);beginFavoriteEdit()");
  assert.equal(a.element('food-form-title').textContent,'Edit favorite');
  assert.equal(a.element('food-portion-field').hidden,true);
  assert.equal(a.element('save-favorite-field').hidden,true);
  assert.match(a.element('food-form-context').textContent,/No food will be logged/);
  assert.match(a.element('logging-date-label').textContent,/Viewing /);
  a.element('food-name').value='Favorite revised';
  a.element('food-calories').value='0'; a.element('food-protein').value='';
  a.run('addFood()');
  assert.deepEqual(JSON.parse(a.map.get('fl_favorites')),[{name:'Favorite revised',calories:0,protein:null},original[1]]);
  assert.equal(a.map.get(key),loggedToday);
  assert.equal(a.map.get(pastKey),historical);
  assert.equal(a.map.get('fl_recent'),recents);
  assert.equal(a.run('undoAction.type'),'add');
  assert.equal(a.element('food-form-card').hidden,true);
  assert.match(a.element('food-template-status').textContent,/No food was logged/);
  a.run("quickAdd('favorite',0)");
  const latest=JSON.parse(a.map.get(pastKey)).at(-1);
  assert.deepEqual([latest.name,latest.calories,latest.protein],['Favorite revised',0,null]);
});

test('favorite edits reject duplicate or stale definitions and failed writes keep the draft', () => {
  const original=[{name:'Favorite',calories:111,protein:8},{name:'Other',calories:60,protein:0}];
  const a=setup({initial:{fl_favorites:JSON.stringify(original)}}), key='fl_favorites';
  a.run("prepareQuick('favorite',0);beginFavoriteEdit()");
  a.element('food-name').value='Other'; a.element('food-calories').value='60'; a.element('food-protein').value='0';
  a.run('addFood()');
  assert.match(a.element('food-error').textContent,/already exists/);
  assert.equal(a.map.get(key),JSON.stringify(original));
  a.element('food-name').value='New favorite';
  a.failWrites(true); a.run('addFood()');
  assert.match(a.element('food-error').textContent,/not saved/);
  assert.equal(a.element('food-form-card').hidden,false);
  assert.equal(a.element('food-name').value,'New favorite');
  a.failWrites(false);
  const changed=[{...original[0],protein:10},original[1]];
  a.map.set(key,JSON.stringify(changed));
  a.run('addFood()');
  assert.match(a.element('food-error').textContent,/changed elsewhere/);
  assert.equal(a.map.get(key),JSON.stringify(changed));
  assert.equal(a.map.get('fl_food_'+a.date),JSON.stringify(a.original));
});

test('switching from changed serving adjustment to favorite edit requires confirmation', () => {
  const a=setup({confirm:false,initial:{fl_favorites:JSON.stringify([{name:'Favorite',calories:100,protein:10}])}});
  a.run("prepareQuick('favorite',0)");
  a.element('qty-input').value='2';
  a.run('beginFavoriteEdit()');
  assert.equal(a.run('favoriteEdit'),null);
  assert.equal(a.element('qty-input').value,'2');
  assert.equal(a.element('food-form-title').textContent,'Adjust serving');
});

test('weight edit and delete are individual corrections even on a duplicate legacy date, with chart updates', () => {
  const date=core.localDateKey(), yesterday=core.shiftDate(date,-1);
  const original=[{date,weight:175},{date:yesterday,weight:170},{date:yesterday,weight:171}];
  const a=setup({initial:{fl_weight:JSON.stringify(original)}});
  a.run("switchSection('trends',document.getElementById('nav-trends'))");
  assert.match(a.element('weight-summary').innerHTML,/175.0/);
  assert.match(a.element('weight-list-card').innerHTML,/editWeight\(2\)/);
  a.run('editWeight(2)');
  assert.equal(a.element('weight-date').disabled,true);
  assert.equal(a.element('weight-date').value,yesterday);
  assert.equal(a.element('weight-input').value,171);
  a.element('weight-input').value='172.5'; a.run('addWeight()');
  const corrected=[original[0],original[1],{date:yesterday,weight:172.5}];
  assert.deepEqual(JSON.parse(a.map.get('fl_weight')),corrected);
  assert.equal(a.element('weight-date').disabled,false);
  assert.match(a.element('weight-list-card').innerHTML,/172.5/);
  assert.deepEqual(Array.from(a.run("getTrendData('7D').weight.at(-2).measurements"),x=>x.weight),[170,172.5]);
  a.run('removeWeight(1)');
  assert.deepEqual(JSON.parse(a.map.get('fl_weight')),[original[0],corrected[2]]);
  assert.deepEqual(Array.from(a.run("getTrendData('7D').weight.at(-2).measurements"),x=>x.weight),[172.5]);
});

test('weight corrections protect stale and duplicate entries, reject failed writes, and confirm destructive actions', () => {
  const today=core.localDateKey(), yesterday=core.shiftDate(today,-1);
  const original=[{date:yesterday,weight:170},{date:today,weight:171},{date:today,weight:172}];
  const a=setup({initial:{fl_weight:JSON.stringify(original)}});
  a.element('weight-input').value='180';a.run('addWeight()');
  assert.match(a.element('weight-error').textContent,/Multiple weigh-ins/);
  assert.deepEqual(JSON.parse(a.map.get('fl_weight')),original);
  a.run('editWeight(1)');
  a.element('weight-input').value='171.5';a.failWrites(true);a.run('addWeight()');
  assert.equal(a.element('weight-input').value,'171.5');
  assert.equal(a.element('weight-date').disabled,true);
  assert.deepEqual(JSON.parse(a.map.get('fl_weight')),original);
  a.failWrites(false);
  const external=[original[0],{date:today,weight:173},original[2]];
  a.map.set('fl_weight',JSON.stringify(external));
  a.run('addWeight()');
  assert.match(a.element('weight-error').textContent,/changed elsewhere/);
  assert.deepEqual(JSON.parse(a.map.get('fl_weight')),external);
  a.run('cancelWeightEdit()');
  assert.equal(a.element('weight-date').disabled,false);
  const b=setup({confirm:false,initial:{fl_weight:JSON.stringify([original[1]])}});
  b.run('removeWeight(0)');
  assert.deepEqual(JSON.parse(b.map.get('fl_weight')),[original[1]]);
  b.element('weight-input').value='180'; b.run('addWeight()');
  assert.deepEqual(JSON.parse(b.map.get('fl_weight')),[original[1]]);
});

test('older weight history is accessible without initially rendering all entries', () => {
  const today=core.localDateKey(), entries=Array.from({length:25},(_,i)=>({date:core.shiftDate(today,-25+i),weight:150+i}));
  const a=setup({initial:{fl_weight:JSON.stringify(entries)}});
  assert.equal(a.element('show-more-weight').hidden,false);
  assert.equal((a.element('weight-list-card').innerHTML.match(/onclick="editWeight/g)||[]).length,20);
  a.run('showMoreWeights()');
  assert.equal(a.element('show-more-weight').hidden,true);
  assert.equal((a.element('weight-list-card').innerHTML.match(/onclick="editWeight/g)||[]).length,25);
  a.run('editWeight(0)');
  assert.equal(a.element('weight-date').value,entries[0].date);
});

test('saving on a date with one existing weight replaces only that confirmed record', () => {
  const today=core.localDateKey(), past=core.shiftDate(today,-1);
  const a=setup({initial:{fl_weight:JSON.stringify([{date:past,weight:169},{date:today,weight:170}])}});
  a.element('weight-input').value='170.4';
  a.run('addWeight()');
  assert.deepEqual(JSON.parse(a.map.get('fl_weight')),[{date:past,weight:169},{date:today,weight:170.4}]);
  assert.match(a.element('weight-status').textContent,/Weight saved/);
});

test('restoring a backup clears favorite and weight correction drafts and refreshes their definitions', async () => {
  const date=core.localDateKey();
  const a=setup({initial:{fl_favorites:JSON.stringify([{name:'Old favorite',calories:11,protein:2}]),fl_weight:JSON.stringify([{date,weight:170}])}});
  a.run("prepareQuick('favorite',0);beginFavoriteEdit();editWeight(0)");
  assert.ok(a.run('favoriteEdit'));
  assert.ok(a.run('weightEditing'));
  const backup={format:'FuelLog',version:1,exportedAt:new Date().toISOString(),records:{fl_favorites:[{name:'New favorite',calories:22,protein:4}],fl_weight:[{date,weight:173}]}};
  await a.run(`previewBackup({size:100,text:async()=>JSON.stringify(${JSON.stringify(backup)})})`);
  assert.equal(a.run('confirmRestore()'),true);
  assert.equal(a.run('favoriteEdit'),null);
  assert.equal(a.run('weightEditing'),null);
  assert.equal(a.element('weight-date').disabled,false);
  assert.equal(a.element('food-form-card').hidden,true);
  assert.match(a.element('favorites-list').innerHTML,/New favorite/);
  assert.match(a.element('weight-list-card').innerHTML,/173.0/);
});
