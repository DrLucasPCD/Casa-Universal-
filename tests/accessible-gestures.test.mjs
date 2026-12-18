import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const context=vm.createContext({});vm.runInContext(readFileSync(new URL('../static/motion-gestures.js',import.meta.url),'utf8'),context);vm.runInContext(readFileSync(new URL('../static/accessible-gestures.js',import.meta.url),'utf8'),context);
// Regression coverage for the explicitly supported previous interaction mode.
const legacy=(settings={})=>context.CasaAccessibleGestures.create({motionMode:'continuous',projectorConfirm:'dwell',...settings});
const create=()=>legacy({dwellMs:1500,stability:.07,movement:.05});
const hand=(extra={})=>({present:true,x:.5,y:.5,...extra});
const target=(type='switch')=>({id:'test',type});
function dwell(engine,t=target(),start=0){let out=[];for(let now=start;now<=start+1500;now+=100)out.push(...engine.sample(hand(),t,now));return out;}
test('comfortable hand confirms once by dwell without finger or pinch requirements',()=>{
  const engine=create();assert.equal(dwell(engine)[0].type,'activate');
  for(let now=1600;now<5000;now+=100)assert.equal(engine.sample(hand(),target(),now).length,0);
  assert.equal(engine.report().phase,'release');
});
test('brief recognition loss cannot repeat a switch; deliberate absence rearms',()=>{
  const engine=create();dwell(engine);engine.sample({present:false},null,1600);
  assert.equal(dwell(engine,target(),1700).length,0);
  engine.sample({present:false},null,3300);engine.sample({present:false},null,4600);
  assert.equal(dwell(engine,target(),4700)[0].type,'activate');
});
test('small movements are tolerated but drift or a changed target resets dwell',()=>{
  const engine=create();engine.sample(hand(),target(),0);
  for(let now=100;now<=1400;now+=100)engine.sample(hand({x:.52}),target(),now);
  engine.sample(hand({x:.7}),target(),1500);assert.equal(engine.report().progress,0);
  engine.sample(hand({x:.7}),{id:'other',type:'switch'},1600);assert.equal(engine.report().progress,0);
});
test('legacy curtain requires dwell before continuous directional pulses',()=>{
  const engine=create(),t=target('curtain');assert.equal(dwell(engine,t).length,0);
  assert.equal(engine.sample(hand({y:.4}),t,1600)[0].direction,'open');
  assert.equal(engine.sample(hand({y:.2}),t,1700).length,0);
  for(let now=1800;now<=2400;now+=100)engine.sample(hand({y:.4}),t,now);
  assert.equal(engine.sample(hand({y:.6}),t,2500)[0].direction,'close');
  engine.sample({present:false},null,2600);assert.equal(engine.report().phase,'paused');engine.sample({present:false},null,3600);assert.equal(engine.report().targetId,null);
});
test('legacy projector navigation and OK use movement and dwell, not pinch',()=>{
  const engine=create(),t=target('projector');dwell(engine,t);
  assert.equal(engine.sample(hand({x:.6}),t,1600)[0].key,'right');
  let events=[];for(let now=1700;now<=3200;now+=100)events.push(...engine.sample(hand({x:.6}),t,now));
  assert.equal(events.filter(e=>e.key==='ok').length,1);
  for(let now=3300;now<=5000;now+=100)assert.equal(engine.sample(hand({x:.6}),t,now).length,0);
});
test('old frames and lost video cannot complete a dwell',()=>{
  const engine=create();engine.sample(hand(),target(),1000);assert.equal(engine.sample(hand(),target(),900).length,0);
  engine.tick(1700);assert.equal(engine.report().targetId,null);
  assert.equal(engine.sample(hand(),target(),1800).length,0);assert.equal(engine.report().progress,0);
});

test('default fast confirmation completes in 600 ms and still fires once',()=>{
  const engine=legacy();let events=[];
  for(let now=0;now<=600;now+=100)events.push(...engine.sample(hand(),target(),now));
  assert.equal(events.length,1);assert.equal(events[0].type,'activate');
  for(let now=700;now<2000;now+=100)assert.equal(engine.sample(hand(),target(),now).length,0);
});

test('brief occlusion pauses a confirmed target and reanchors without sending a jump',()=>{
  const engine=create(),t=target('curtain');dwell(engine,t);
  engine.sample({present:false},null,1600);assert.equal(engine.report().phase,'paused');
  assert.equal(engine.sample(hand({y:.3}),t,1700).length,0);
  assert.equal(engine.sample(hand({y:.2}),t,1800)[0].direction,'open');
});

test('pointing switches between appliances without a menu or removing the hand',()=>{
  const engine=legacy({automatic:true}),a={id:'lamp',type:'switch'},b={id:'fan',type:'switch'};
  let events=[];for(let now=0;now<=600;now+=100)events.push(...engine.sample(hand(),a,now));
  assert.equal(events[0].targetId,'lamp');
  events=[];for(let now=700;now<=1400;now+=100)events.push(...engine.sample(hand(),b,now));
  assert.equal(events.length,1);assert.equal(events[0].targetId,'fan');
  for(let now=1500;now<=2000;now+=100)assert.equal(engine.sample(hand(),b,now).length,0);
});
test('transient target jitter and ambiguous pointing do not toggle another appliance',()=>{
  const engine=legacy({automatic:true}),a={id:'lamp',type:'switch'},b={id:'fan',type:'switch'};
  for(let now=0;now<=600;now+=100)engine.sample(hand(),a,now);
  assert.equal(engine.sample(hand(),b,700).length,0);assert.equal(engine.sample(hand(),a,800).length,0);
  for(let now=900;now<=1800;now+=100)assert.equal(engine.sample(hand({pointingAmbiguous:true}),null,now).length,0);
  assert.equal(engine.report().phase,'ambiguous');assert.equal(engine.sample(hand(),a,1900).length,0);
});
test('point away to rearm the same light while keeping the hand visible',()=>{
  const engine=legacy({automatic:true}),t={id:'lamp',type:'switch'};
  for(let now=0;now<=600;now+=100)engine.sample(hand(),t,now);
  for(let now=700;now<=1500;now+=100)engine.sample(hand(),null,now);
  let out=[];for(let now=1600;now<=2200;now+=100)out.push(...engine.sample(hand(),t,now));assert.equal(out.length,1);
});
test('raising the arm keeps the curtain selected even when the ray crosses a light',()=>{
  const engine=legacy({automatic:true}),cover={id:'cover',type:'curtain'},lamp={id:'lamp',type:'switch'};
  for(let now=0;now<=600;now+=100)engine.sample(hand(),cover,now);
  const out=engine.sample(hand({y:.2}),lamp,700);
  assert.equal(out[0].type,'curtain-motion');assert.equal(out[0].direction,'open');
  for(let now=800;now<=1400;now+=100)assert.ok(engine.sample(hand({y:.2}),lamp,now).every(x=>x.type!=='activate'));
  assert.equal(engine.report().targetId,'cover');
  for(let now=1500;now<=1900;now+=100)assert.equal(engine.sample(hand({armLowered:true,y:.8}),lamp,now).length,0);
  assert.equal(engine.report().targetId,null);
  let events=[];for(let now=2000;now<=2700;now+=100)events.push(...engine.sample(hand(),lamp,now));
  assert.equal(events[0].type,'activate');assert.equal(events[0].targetId,'lamp');
});

test('a camera freeze cannot re-toggle a light still being pointed at',()=>{
  const engine=legacy({automatic:true}),t={id:'lamp',type:'switch'};
  for(let now=0;now<=600;now+=100)engine.sample(hand(),t,now);
  engine.tick(5000);
  for(let now=5100;now<=7000;now+=100)assert.equal(engine.sample(hand(),t,now).length,0);
});

 test('elbow loss cannot rearm a light while the wrist remains visible',()=>{
  const engine=legacy({automatic:true}),t={id:'lamp',type:'switch'};
  for(let now=0;now<=600;now+=100)engine.sample(hand(),t,now);
  for(let now=700;now<=3000;now+=100)assert.equal(engine.sample(hand({pointingUnavailable:true}),null,now).length,0);
  for(let now=3100;now<=4000;now+=100)assert.equal(engine.sample(hand(),t,now).length,0);
});
 test('a confirmed curtain follows the visible wrist without needing the elbow',()=>{
  const engine=legacy({automatic:true}),t={id:'cover',type:'curtain'};
  for(let now=0;now<=600;now+=100)engine.sample(hand(),t,now);
  assert.equal(engine.sample(hand({pointingUnavailable:true,y:.4}),null,700)[0].direction,'open');
});
 test('brief missing detections preserve partial dwell but never advance it',()=>{
  const engine=legacy({automatic:true}),t={id:'lamp',type:'switch'};
  for(let now=0;now<=300;now+=100)engine.sample(hand(),t,now);
  engine.sample({present:false},null,400);assert.equal(engine.report().targetId,'lamp');assert.equal(engine.report().progress,.5);
  engine.sample({present:false},null,500);assert.equal(engine.report().progress,.5);
  assert.equal(engine.sample(hand(),t,600).length,0);
  assert.equal(engine.sample(hand(),t,700).length,0);
  assert.equal(engine.sample(hand(),t,800)[0].type,'activate');
});
 test('uncertain pointing cannot complete or rearm a dwell',()=>{
  const engine=legacy({automatic:true}),t={id:'lamp',type:'switch'};
  for(let now=0;now<=400;now+=100)engine.sample(hand(),t,now);
  for(let now=500;now<=1200;now+=100)assert.equal(engine.sample(hand({pointingUnavailable:true}),null,now).length,0);
  assert.equal(engine.report().targetId,null);
  assert.equal(engine.sample(hand(),t,1300).length,0);assert.equal(engine.report().progress,0);
});

 test('a single long occlusion resets partial confirmation even without intermediate detections',()=>{
  const engine=legacy({automatic:true}),t={id:'lamp',type:'switch'};
  for(let now=0;now<=400;now+=100)engine.sample(hand(),t,now);
  engine.sample({present:false},null,500);
  assert.equal(engine.sample(hand(),t,1000).length,0);assert.equal(engine.report().progress,0);
});

 test('automatic light activation survives prolonged model loss without a second toggle',()=>{
  const engine=legacy({automatic:true}),t={id:'lamp',type:'switch'};
  for(let now=0;now<=600;now+=100)engine.sample(hand(),t,now);
  for(let now=700;now<=4000;now+=100)engine.sample({present:false},null,now);
  for(let now=4100;now<=6000;now+=100)assert.equal(engine.sample(hand(),t,now).length,0);
});

 test('waiting for the central preserves the curtain lock and tracks fresh motion without queued actions',()=>{
  const engine=legacy({automatic:true}),cover={id:'cover',type:'curtain'},lamp={id:'lamp',type:'switch'};
  for(let now=0;now<=600;now+=100)engine.sample(hand(),cover,now);
  assert.equal(engine.sample(hand({y:.4}),cover,700)[0].direction,'open');
  for(let now=800;now<=3000;now+=100)assert.equal(engine.sample(hand({y:.3}),lamp,now,{actionsEnabled:false}).length,0);
  assert.equal(engine.report().targetId,'cover');
  const events=engine.sample(hand({y:.3}),lamp,3100);assert.equal(events[0].type,'curtain-motion');assert.equal(events[0].direction,'open');
  assert.equal(engine.sample(hand({y:.3}),lamp,3200).length,0);
});

 test('brief pointing misses preserve partial confirmation without counting the missing interval',()=>{
  const engine=legacy({automatic:true}),t={id:'lamp',type:'switch'};
  for(let now=0;now<=300;now+=100)engine.sample(hand(),t,now);
  engine.sample(hand(),null,400);engine.sample(hand(),null,500);
  assert.equal(engine.report().targetId,'lamp');assert.equal(engine.report().progress,.5);
  assert.equal(engine.sample(hand(),t,600).length,0);assert.equal(engine.sample(hand(),t,700).length,0);
  assert.equal(engine.sample(hand(),t,800)[0].type,'activate');
});

test('ambiguous frames never finish a partial light confirmation',()=>{
  const engine=legacy({automatic:true}),lamp=target();
  for(let t=0;t<=400;t+=100)engine.sample(hand(),lamp,t);
  for(let t=500;t<=1100;t+=100)engine.sample(hand({pointingAmbiguous:true}),null,t);
  assert.equal(engine.sample(hand(),lamp,1200).length,0);
  assert.equal(engine.report().progress,0);
});
test('crossing a second switch while moving does not count as holding still',()=>{
  const engine=legacy({automatic:true}),lamp=target(),fan={id:'fan',type:'switch'};
  for(let t=0;t<=600;t+=100)engine.sample(hand(),lamp,t);
  for(let t=700;t<=1400;t+=100){
    const x=Math.min(.8,.5+(t-700)/1000);
    assert.equal(engine.sample(hand({x}),fan,t).length,0);
  }
  assert.equal(engine.sample(hand({x:.8}),fan,1600)[0].targetId,'fan');
});
