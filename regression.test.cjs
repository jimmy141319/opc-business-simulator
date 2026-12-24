const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
const source=html.match(/<script>([\s\S]*?)<\/script>/)[1];
class Element{
  constructor(){this.children=[];this.dataset={};this.attrs={};this.events={};this.hidden=false;this.disabled=false;this.textContent='';this.focused=false;}
  setAttribute(k,v){this.attrs[k]=String(v)}
  append(...nodes){this.children.push(...nodes)}
  replaceChildren(...nodes){this.children=[...nodes]}
  addEventListener(name,fn){this.events[name]=fn}
  click(){if(!this.disabled)this.events.click?.()}
  focus(){this.focused=true}
}
function setup(){
  const els=Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],new Element()]));
  const document={getElementById:id=>{assert.ok(els[id],id);return els[id]},createElement:()=>new Element()};
  const ctx=vm.createContext({document});
  vm.runInContext(source,ctx);
  const run=code=>vm.runInContext(code,ctx);
  const json=expr=>JSON.parse(run('JSON.stringify('+expr+')'));
  return {els,run,json};
}
// Independently transcribed from the original inline index.html action functions:
// [one-time cost, income delta, expense delta, momentum delta, morale delta].
const original=[
 [['cut_mkt',0,0,-8000,-15,0],['ai_ops',10000,0,-3000,5,5],['ht_focus',5000,3000,0,20,-10]],
 [['bonuses',12000,0,0,5,25],['ai_engineering',15000,0,0,-5,10],['outsource',0,0,-6000,-15,0]],
 [['board_ppt',5000,0,0,15,0],['launch',10000,15000,-2000,10,-10],['hiring',25000,0,2000,0,20]]
];
function oracle(s,a){
  const [id,cost,di,de,dm,dmo]=a;
  const income=s.income+di, expense=Math.max(0,s.expense+de);
  const net=income-expense,total=net-cost,cash=s.cash+total;
  return {id,cost,income,expense,net,total,cash,opening:s.cash,momentum:Math.max(0,Math.min(100,s.momentum+dm)),morale:Math.max(0,Math.min(100,s.morale+dmo)),runway:cash<=0?0:net>=0?null:Math.floor(cash/-net)};
}
for(let a=0;a<3;a++)for(let b=0;b<3;b++)for(let c=0;c<3;c++){
  const route=[a,b,c];
  test('3-month UI flow and numeric oracle '+route.join('-'),()=>{
    const l=setup(),e=l.els;
    let expected={cash:87200,income:2100,expense:14500,momentum:48,morale:62};
    assert.equal(e.runway.textContent,'7 個月');
    for(let i=0;i<3;i++){
      assert.equal(e.decision.hidden,false);assert.equal(e.report.hidden,true);assert.equal(e.choices.children.length,3);
      assert.equal(e.execute.disabled,true);
      const button=e.choices.children[route[i]], data=original[i][route[i]];
      assert.equal(button.dataset.id,data[0]);
      button.click();
      assert.equal(button.attrs['aria-pressed'],'true');
      e.execute.click();
      expected=oracle(expected,data);
      const actual=l.json('state.history.at(-1)');
      for(const [k,v] of Object.entries(expected))assert.equal(actual[k],v,k);
      assert.equal(l.run('state.month'),i+1);
      assert.equal(e.decision.hidden,true);assert.equal(e.report.hidden,false);
      assert.equal(e.cash.textContent,(expected.cash<0?'−':'')+'$'+Math.abs(expected.cash).toLocaleString('en-US'));
      assert.equal(e.ledger.children.length,8);
      const row=k=>e.ledger.children.find(x=>x.children[0].textContent===k)?.children[1].textContent;
      assert.equal(row('期末現金'),e.cash.textContent);
      assert.equal(row('月底可支撐'),e.runway.textContent);
      e.continue.click();
    }
    assert.equal(e.board.hidden,false);assert.equal(e.history.children.length,3);
    const pass=expected.cash>0&&(expected.runway===null||expected.runway>=3)&&expected.momentum>=50;
    assert.equal(l.run('boardOf(state).pass'),pass);
    assert.equal(e.boardTitle.textContent,pass?'模擬評核通過':'模擬評核未通過');
    e.restart.click();assert.deepEqual(l.json('state'),{month:0,cash:87200,income:2100,expense:14500,momentum:48,morale:62,history:[]});assert.equal(e.decision.hidden,false);assert.equal(e.board.hidden,true);assert.equal(e.choices.children.length,3);assert.equal(e.execute.disabled,true);
  });
}
test('live regression: high-ticket/AI dev/launch final cash 46000, net 7600, corrected board pass',()=>{
  const l=setup(),e=l.els;
  for(const i of [2,1,1]){e.choices.children[i].click();e.execute.click();e.continue.click()}
  const s=l.json('state');assert.equal(s.cash,46000);assert.equal(s.income,20100);assert.equal(s.expense,12500);assert.equal(s.momentum,73);assert.equal(s.morale,52);
  assert.deepEqual(s.history.map(x=>x.total),[-14400,-24400,-2400]);
  assert.deepEqual(s.history.map(x=>x.cash),[72800,48400,46000]);
  assert.equal(e.net.textContent,'+$7,600');assert.equal(e.runway.textContent,'無淨耗用');assert.equal(e.boardTitle.textContent,'模擬評核通過');
});
test('no selection, unknown or wrong-month choice never advances',()=>{
  const l=setup();l.run('execute()');assert.equal(l.run('state.month'),0);
  l.run("selectAction('launch',0)");l.run('execute()');assert.equal(l.run('state.month'),0);assert.equal(l.run("advance(state,'launch')"),null);
});
test('selecting a second option replaces first and executes only once',()=>{
  const l=setup(),e=l.els;e.choices.children[0].click();e.choices.children[2].click();
  assert.equal(e.choices.children[0].attrs['aria-pressed'],'false');assert.equal(e.choices.children[2].attrs['aria-pressed'],'true');
  e.execute.click();l.run('execute()');assert.equal(l.run('state.month'),1);assert.equal(l.run('state.cash'),72800);assert.equal(l.run('state.history.length'),1);
});
test('rapid acknowledge and stale action closure do not skip or select next month',()=>{
  const l=setup(),e=l.els;const stale=e.choices.children[0];stale.click();e.execute.click();e.continue.click();l.run('acknowledge()');stale.click();assert.equal(l.run('state.month'),1);assert.equal(l.run('selected'),null);assert.equal(e.execute.disabled,true);
});
test('runway boundary: nonpositive cash, break-even, deficit, surplus, whole months',()=>{
  const l=setup();
  assert.equal(l.run('runwayOf({cash:0,income:5,expense:3})'),0);
  assert.equal(l.run('runwayOf({cash:-100,income:5,expense:3})'),0);
  assert.equal(l.run('runwayOf({cash:100,income:5,expense:5})'),null);
  assert.equal(l.run('runwayOf({cash:100,income:7,expense:5})'),null);
  assert.equal(l.run('runwayOf({cash:100,income:0,expense:30})'),3);
  assert.equal(l.run('runwayOf({cash:20,income:0,expense:30})'),0);
});
test('cost reduction cannot turn operating expense into fictitious revenue',()=>{
  const l=setup();l.run("state=advance(advance(advance(state,'cut_mkt'),'outsource'),'launch')");
  assert.equal(l.run('state.expense'),0);assert.equal(l.run('state.income'),17100);
});
test('board guard is unavailable before month 3; cash/runway/momentum gates are independent',()=>{
  const l=setup();assert.equal(l.run('boardOf(state)'),null);
  assert.equal(l.run('boardOf({month:3,cash:0,income:5,expense:3,momentum:90}).pass'),false);
  assert.equal(l.run('boardOf({month:3,cash:200,income:0,expense:100,momentum:90}).pass'),false);
  assert.equal(l.run('boardOf({month:3,cash:300,income:0,expense:100,momentum:49}).pass'),false);
  assert.equal(l.run('boardOf({month:3,cash:300,income:0,expense:100,momentum:50}).pass'),true);
});
test('single HTML contains no external asset or network calls and preserves viewport zoom',()=>{
  assert.doesNotMatch(html,/(?:src|href)=["']https?:|@import|fetch\(|XMLHttpRequest|localStorage|user-scalable=no/i);
  assert.match(html,/default-src 'none'/);assert.match(html,/name="viewport"/);
  assert.match(html,/@media\(max-width:640px\)/);
});
