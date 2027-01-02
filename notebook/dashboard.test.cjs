'use strict';
// Browser regressions for the Pages subdirectory. Serve reviewed local bytes only.
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {randomUUID,createHash}=require('node:crypto');
const pw=require('playwright');
const root=path.resolve(__dirname,'..');
const read=name=>fs.readFileSync(path.join(root,name));
const json=name=>JSON.parse(read(name));
const catalog=json('catalog.json');
const registry=json('notebook/registry.json');
const tests=json('notebook/data/tests.json');
const site='https://minesoil.github.io/Argus.vac-manual/';
const sha='3'.repeat(40);
const api='https://api.github.com/repos/minesoil/Argus.vac-manual/';
const raw='https://raw.githubusercontent.com/minesoil/Argus.vac-manual/'+sha+'/';
const files=catalog.files.map(r=>({...r,type:'blob',mode:'100644'}));
const escapePath=name=>name.split('/').map(encodeURIComponent).join('/');
const forFile=path=>'#file='+encodeURIComponent(path);
const browsers={};
let server,base;
before(async()=>{
  server=spawn(process.env.PYTHON||'python',['-B','-u','notebook/preview.py'],{
    cwd:root,windowsHide:true,stdio:['ignore','pipe','inherit']
  });
  const first=await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>[])]);
  base=String(first[0]).trim();
  assert.match(base,/^http:\/\/127\.0\.0\.1:\d+\/Argus\.vac-manual\/$/);
  for(const engine of ['chromium','webkit']){
    const options={headless:true};
    if(engine==='chromium') {
      if(process.env.ARGUS_TEST_CHROMIUM)options.executablePath=process.env.ARGUS_TEST_CHROMIUM;
      else options.channel='chromium';
    }
    browsers[engine]=await pw[engine].launch(options);
  }
});
after(async()=>{
  await Promise.all(Object.values(browsers).map(b=>b.close()));
  server?.kill();
});

async function visit(t,engine,mode='snapshot',width=834,extras=[]){
  const context=await browsers[engine].newContext({
    viewport:{width,height:width>1100?910:1112},hasTouch:width<=1100,
    reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:true
  });
  const p=await context.newPage(),errors=[],calls=[],unexpected=[];
  const net={mode,release:null,waiting:false,raw:new Map(),blockLocal:[]};
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',msg=>{if(msg.type()==='error'&&/Content Security Policy|Refused|Uncaught/i.test(msg.text()))errors.push(msg.text());});
  p.setDefaultTimeout(12000);
  await context.route('**/*',async route=>{
    const req=route.request(),url=req.url();
    calls.push(url);
    // WebKit exposes browser-owned blob URLs while decoding video. They do not fetch a host.
    if(url.startsWith('blob:'+new URL(base).origin+'/'))return route.continue();
    if(url.startsWith(base)&&!net.blockLocal.includes(url))return route.continue();
    if(url.startsWith(base))return route.abort();
    if(url.startsWith(raw)) {
      const name=decodeURIComponent(url.slice(raw.length));
      if(net.mode==='fresh'&&net.raw.has(name))return route.fulfill({body:net.raw.get(name),contentType:'text/plain',headers:{'Access-Control-Allow-Origin':'*'}});
      return route.abort();
    }
    if(url===api+'branches/main'||url===api+'git/trees/'+sha+'?recursive=1') {
      if(net.mode==='delay'&&url.includes('/git/trees/')){
        net.waiting=true;await new Promise(resolve=>{net.release=resolve;});
      }
      if(net.mode!=='fresh'&&net.mode!=='delay')return route.abort();
      return route.fulfill({json:url.includes('/branches/')?{commit:{sha}}:{tree:[...files,...extras]},headers:{'Access-Control-Allow-Origin':'*'}});
    }
    if(url==='https://api.github.com/repos/minesoil/Argus_Vac_Main_Code/branches/main')return route.abort();
    unexpected.push(new URL(url).origin);
    return route.abort();
  });
  await p.addInitScript(()=>{
    const save=value=>{window.copied=value;};
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async s=>save(s)}});
    window.prompt=(_,s)=>save(s);
  });
  t.after(async()=>{
    net.release?.();await context.close();
    assert.deepEqual(unexpected,[],'Unexpected network destination');
    assert.deepEqual(errors,[],'Browser exception or policy violation');
  });
  return {p,net,calls};
}
const go=async(p,hash,selector)=>{
  await p.goto(base+hash);
  if(selector)await p.locator(selector).first().waitFor();
};
const textOf=(p,selector)=>p.locator(selector).innerText();
const level=async(p,n)=>{
  const b=p.locator('[data-level="'+n+'"]');
  // Locator auto-scrolling moves sticky headers before pointerdown in Chromium.
  const box=await b.boundingBox();assert.ok(box&&box.y>=0);
  const x=box.x+box.width/2,y=box.y+box.height/2;
  if(await p.evaluate(()=>navigator.maxTouchPoints>0))await p.touchscreen.tap(x,y);
  else await p.mouse.click(x,y);
  assert.equal(await b.getAttribute('aria-pressed'),'true');
};
async function copy(p) {
  await p.evaluate(()=>{window.copied='';});
  await p.locator('#share').click();
  await p.waitForFunction(()=>!!window.copied);
  const result=await p.evaluate(()=>window.copied);
  assert.equal(result.split('#')[0],site);
  return new URL(result);
}
const pauseAt=async (p,step)=>{
  await p.locator('#experiment [type=range]').evaluate((el,x)=>{
    el.value=x;el.dispatchEvent(new Event('input',{bubbles:true}));
  },step);
};
const stateOf=p=>p.locator('#experiment').evaluate(el=>[...el.querySelectorAll('select,input')].map(n=>n.value));
const opt=(p,name,value)=>p.getByLabel(name,{exact:true}).selectOption(String(value));
const button=(p,name)=>p.getByRole('button',{name,exact:true});
async function limitHistory(p) {
  await p.addInitScript(()=>{
    window.deniedHistory={};
    for(const method of ['pushState','replaceState']) {
      const write=history[method].bind(history);
      history[method]=(...args)=>{
        if(window.deniedHistory[method])throw new DOMException('Browser rate limit','SecurityError');
        return write(...args);
      };
    }
  });
}
const denyHistory=(p,settings)=>p.evaluate(value=>{window.deniedHistory=value;},settings);
const fragment=url=>new URLSearchParams(new URL(url).hash.slice(1));
const chapter=async(p,topic,section)=>{
  await p.locator(`.rail a[href="#topic=${topic}&section=${section}"]`).click();
  const id=section==='experiment'?'experiment':'read-'+section;
  await p.locator('#'+id+':focus').waitFor();
  await stable(p,'#'+id);
};
const stable=async(p,selector)=>{
  await p.waitForFunction(s=>{
    const n=document.querySelector(s);if(!n)return false;
    return n.getBoundingClientRect().top>=0 && n.getBoundingClientRect().top<innerHeight;
  },selector);
};

for(const engine of ['chromium','webkit']) {
  for(const mode of ['fresh','snapshot'])test(engine+' '+mode+': decode, pause, seek and download every movie',{timeout:300000},async t=>{
    const {p}=await visit(t,engine,mode,engine==='webkit'?820:1440);
    await go(p,'#topic=movies','.movie-list');
    assert.equal(await p.locator('.movie-row').count(),registry.movies.length);
    assert.equal(registry.movies.filter(m=>m.path.startsWith('robot_control/')&&m.path.includes('/replays/')).length,14);
    assert.equal(registry.movies.filter(m=>m.path.includes('/stop-study/')).length,2);
    await p.waitForFunction(()=>!document.getElementById('refresh').disabled);
    assert.match(await p.locator('#sync-label').textContent(),mode==='fresh'?/^GitHub · 3333333/:/^Site snapshot · \d{4}-\d\d-\d\d/);
    const gallery=await p.locator('.movie-row').evaluateAll(a=>a.map(n=>n.hash));
    for(const m of registry.movies){
      const hash=forFile(m.path),url=base+escapePath(m.path);
      assert.ok(gallery.includes(hash),m.title);
      await go(p,hash);
      await p.waitForFunction(target=>document.querySelector('#file-content video')?.src===target,url);
      const video=p.locator('#file-content video');
      assert.equal(await p.locator('#download').getAttribute('href'),url);
      assert.equal(await p.locator('#file-context strong').textContent(),m.title);
      const frame=await video.evaluate(async v=>{
        const fail=ms=>new Promise((_,reject)=>setTimeout(()=>reject(new Error('Media deadline')),ms));
        await Promise.race([v.play(),fail(8000)]);
        await Promise.race([new Promise(ok=>{
          const check=()=>v.currentTime>.18?ok():requestAnimationFrame(check);check();
        }),fail(5000)]);
        v.pause();
        const seek=new Promise(ok=>v.addEventListener('seeked',ok,{once:true}));
        const target=Math.min(.5,v.duration*.5);v.currentTime=target;
        await Promise.race([seek,fail(5000)]);
        await Promise.race([new Promise(ok=>{
          const check=()=>!v.seeking&&Math.abs(v.currentTime-target)<.15?ok():requestAnimationFrame(check);check();
        }),fail(5000)]);
        const c=document.createElement('canvas');c.width=48;c.height=32;
        const ctx=c.getContext('2d');ctx.drawImage(v,0,0,48,32);
        const colors=new Set(ctx.getImageData(0,0,48,32).data).size;
        return {played:v.played.length>0,paused:v.paused,w:v.videoWidth,h:v.videoHeight,
          colors,target,time:v.currentTime,inline:v.playsInline,controls:v.controls};
      });
      assert.ok(frame.paused&&frame.played&&frame.w&&frame.h&&frame.controls&&frame.inline&&frame.colors>20&&Math.abs(frame.time-frame.target)<.15,m.path+' '+JSON.stringify(frame));
      if(m.chapters) {
        assert.equal(await p.locator('#chapters button').count(),m.chapters.length);
        for(const [time,label] of m.chapters.slice(1)){
          await button(p,label).click();
          await p.waitForFunction(t=>{const v=document.querySelector('#file-content video');return !v.seeking&&Math.abs(v.currentTime-t)<.15;},time);
        }
      }
      const [d]=await Promise.all([p.waitForEvent('download'),p.locator('#download').click()]);
      assert.equal(await d.failure(),null,m.path);
      assert.equal(d.url(),url);
      assert.equal(createHash('sha256').update(fs.readFileSync(await d.path())).digest('hex'),
                   createHash('sha256').update(read(m.path)).digest('hex'),m.path);
      await d.delete();
    }
    t.diagnostic(registry.movies.length+' distinct movies decoded and saved byte-for-byte');
  });

  for(const input of ['keyboard','touch'])test(engine+' keeps the chapter fixed through repeated '+input+' reading changes',async t=>{
    const {p}=await visit(t,engine,'snapshot',820);
    const path='#topic=straight-stop&section=checks&case=renewal_before_commit_both_stops_lost&variant=candidate&step=39&edition=student';
    await go(p,path,'.event-focus');
    await stable(p,'#read-checks');
    const bounds=()=>p.evaluate(()=>{
      const title=document.getElementById('read-checks').getBoundingClientRect();
      return {y:title.top,bar:document.querySelector('.topbar').getBoundingClientRect().bottom};
    });
    const start=await bounds(),controls=await stateOf(p);
    assert.ok(start.y>=start.bar && start.y<250);
    assert.match(await textOf(p,'.event-focus'),/\+250 ms/);
    if(input==='keyboard'){
      await p.locator('[data-level=student]').evaluate(b=>b.focus({preventScroll:true}));
    }
    for(let n=0;n<24;n++){
      const edition=n%2?'student':'engineering';
      if(input==='keyboard'){
        await p.keyboard.press(n%2?'Shift+Tab':'Tab');
        assert.equal(await p.evaluate(()=>document.activeElement.dataset.level),edition);
        assert.ok(Math.abs((await bounds()).y-start.y)<2,'Tab to a visible sticky button must not move the reader');
        await p.keyboard.press('Enter');
      }else await level(p,edition);
      const after=await bounds();
      assert.ok(after.y>=after.bar && Math.abs(after.y-start.y)<2,'A round trip must not accumulate scroll drift');
      assert.equal(await p.locator('[data-level='+edition+']').getAttribute('aria-pressed'),'true');
      assert.deepEqual(await stateOf(p),controls);
      assert.match(await textOf(p,'.event-focus'),/\+250 ms/);
      assert.equal(await button(p,'Play').count(),1);
    }
    await p.reload();await p.locator('.event-focus').waitFor();
    await stable(p,'#read-checks');
    assert.deepEqual(await stateOf(p),controls);
    assert.ok(Math.abs((await bounds()).y-start.y)<2);
  });

  test(engine+' denied history keeps the visible chapter and shares the full replay selection',async t=>{
    const {p}=await visit(t,engine,'snapshot',820);
    await limitHistory(p);
    const initial='#topic=straight-stop&section=before&case=renewal_before_commit_both_stops_lost&variant=unchanged&step=20&edition=student';
    await go(p,initial,'.event-focus');
    const start=await stateOf(p);
    const length=await p.evaluate(()=>history.length);
    await denyHistory(p,{replaceState:true,pushState:true});
    await opt(p,'Inspect events from','candidate');
    await button(p,'First zero').click();
    await level(p,'engineering');
    const changed=await stateOf(p);
    assert.notDeepEqual(changed,start);
    assert.match(await textOf(p,'.event-focus'),/\+250 ms/);
    await chapter(p,'straight-stop','checks');
    assert.equal(new URL(p.url()).hash,initial);
    assert.equal(await p.evaluate(()=>history.length),length);
    assert.match(await textOf(p,'#message'),/browser limited history updates/i);
    const shared=fragment(await copy(p));
    for(const [field,value] of Object.entries({section:'checks',edition:'engineering',variant:'candidate',step:changed.at(-1)}))
      assert.equal(shared.get(field),value,field);
    assert.deepEqual(await stateOf(p),changed);
    assert.ok(await button(p,'Play').isVisible());

    await denyHistory(p,{replaceState:true});
    await chapter(p,'straight-stop','confirmation');
    const recovered=fragment(p.url());
    assert.equal(recovered.get('section'),'confirmation');
    for(const field of ['edition','case','variant','step'])assert.equal(recovered.get(field),shared.get(field));
    assert.deepEqual(await stateOf(p),changed);
    await p.goBack();
    await p.locator('#read-before:focus').waitFor();
    assert.deepEqual(await stateOf(p),start);
    assert.equal(await p.locator('html').getAttribute('data-edition'),'student');
    assert.equal(fragment(await copy(p)).get('section'),'before');
    await p.goForward();
    await p.locator('#read-confirmation:focus').waitFor();
    assert.deepEqual(await stateOf(p),changed);

    await denyHistory(p,{pushState:true});
    await chapter(p,'straight-stop','experiment');
    assert.equal(fragment(p.url()).get('section'),'confirmation');
    assert.equal(fragment(await copy(p)).get('section'),'experiment');
    const backLength=await p.evaluate(()=>history.length);
    await level(p,'student');
    assert.equal(await p.evaluate(()=>history.length),backLength);
    const replaced=fragment(p.url());
    assert.equal(replaced.get('section'),'experiment');
    assert.equal(replaced.get('edition'),'student');
    assert.deepEqual(await stateOf(p),changed);
    await chapter(p,'straight-stop','checks');
    assert.equal(fragment(await copy(p)).get('section'),'checks');
    await p.goBack();
    await p.locator('#read-before:focus').waitFor();
    assert.equal(fragment(await copy(p)).get('section'),'before');
    await p.goForward();
    await p.locator('#experiment:focus').waitFor();
    assert.equal(fragment(await copy(p)).get('section'),'experiment');
    assert.deepEqual(await stateOf(p),changed);
    await denyHistory(p,{pushState:true,replaceState:true});
    await level(p,'engineering');
    assert.equal(fragment(p.url()).get('edition'),'student');
    await denyHistory(p,{pushState:true});
    await button(p,'Previous').click();
    assert.equal(fragment(p.url()).get('edition'),'engineering');
    assert.notDeepEqual(await stateOf(p),changed);
    await button(p,'Play').click();
    await chapter(p,'straight-stop','checks');
    assert.ok(await button(p,'Pause').isVisible());
    await button(p,'Pause').click();
  });

  test(engine+' denied chapter writes retain the movie group and discard pending state on public navigation',async t=>{
    const {p}=await visit(t,engine,'snapshot',820);
    await limitHistory(p);
    await go(p,'#topic=movies&section=play&edition=student','.movie-row');
    const [first,group]=[...new Set(registry.movies.map(m=>m.version))];
    await denyHistory(p,{replaceState:true});
    await button(p,first).click();
    assert.equal(fragment(p.url()).get('group'),null);
    await denyHistory(p,{});
    await level(p,'engineering');
    assert.equal(fragment(p.url()).get('group'),first);
    assert.equal(fragment(p.url()).get('edition'),'engineering');
    await p.reload();
    await p.locator('.movie-row').first().waitFor();
    assert.equal(await button(p,first).getAttribute('aria-pressed'),'true');
    assert.equal(await p.locator('html').getAttribute('data-edition'),'engineering');
    await denyHistory(p,{replaceState:true,pushState:true});
    await button(p,group).click();
    await chapter(p,'movies','versions');
    const shared=fragment(await copy(p));
    assert.equal(shared.get('section'),'versions');
    assert.equal(shared.get('group'),group);
    await denyHistory(p,{replaceState:true});
    await chapter(p,'movies','limit');
    assert.equal(fragment(p.url()).get('group'),group);
    assert.equal(await button(p,group).getAttribute('aria-pressed'),'true');
    await denyHistory(p,{replaceState:true,pushState:true});
    await chapter(p,'movies','versions');
    assert.equal(fragment(await copy(p)).get('section'),'versions');
    await go(p,'#topic=school-lab&section=hold','#read-hold');
    assert.equal(fragment(await copy(p)).get('section'),'hold');
    await p.goBack();
    await p.locator('#read-limit:focus').waitFor();
    const restored=fragment(await copy(p));
    assert.equal(restored.get('section'),'limit');
    assert.equal(restored.get('group'),group);
  });

  test(engine+' denies private history pushes without opening or sharing a PC record',async t=>{
    const {p}=await visit(t,engine,'snapshot',820);
    await limitHistory(p);
    const id='history-fixture-'+'a'.repeat(24),title='Synthetic local note.md';
    const item={id,title,category:'Tests',sourceFamily:'Fixture',canDownload:true,bytes:16,aliases:[],
      provenanceRecords:1,artifactType:'document',readingSections:[{topic:'straight-stop',section:'checks',relation:'study-source'}]};
    let reads=0;
    await p.route(base,route=>route.fulfill({contentType:'text/html',
      body:read('index.html').toString().replace('<html ','<html data-private-library ')}));
    await p.route(base+'_library/index',route=>route.fulfill({json:{items:[item]}}));
    await p.route(base+'_library/text/**',route=>{reads++;return route.fulfill({body:'Synthetic note.\n'});});
    await go(p,'#topic=straight-stop&section=sources&edition=student','#read-sources');
    const library=p.getByRole('button',{name:/Study records on this PC/});
    await denyHistory(p,{pushState:true});
    await library.click();
    assert.equal(fragment(p.url()).get('section'),'sources');
    assert.equal(await p.locator('#files').isHidden(),true);
    assert.match(await textOf(p,'#message'),/try the PC link/i);
    assert.ok(!(await copy(p)).href.includes(id));
    assert.equal(await p.evaluate(()=>history.state?.item),undefined);
    await denyHistory(p,{});
    await library.click();
    await p.locator('#pc-overview h3').waitFor();
    if(!(await p.locator('.pc-item').isVisible()))await p.locator('#file-list-toggle').click();
    const row=p.locator('.pc-item').filter({hasText:title});
    await denyHistory(p,{pushState:true});
    await row.click();
    assert.equal(new URL(p.url()).hash,'#pc');
    assert.equal(await p.locator('#share').isDisabled(),true);
    assert.equal(await p.evaluate(()=>shareURL()),'');
    assert.equal(await p.evaluate(()=>history.state?.item),undefined);
    assert.equal(await p.locator('#viewer').isHidden(),true);
    assert.equal(reads,0);
    await denyHistory(p,{});
    await row.click();
    await p.locator('#file-content').getByText('Synthetic note.').waitFor();
    assert.equal(reads,1);
    assert.equal(new URL(p.url()).hash,'#owner');
    assert.equal(await p.evaluate(()=>shareURL()),'');
    await denyHistory(p,{replaceState:true});
    await level(p,'engineering');
    assert.equal(new URL(p.url()).hash,'#owner');
    assert.equal(await p.evaluate(()=>history.state?.item),id);
    assert.equal(await p.locator('#share').isDisabled(),true);
    assert.match(await textOf(p,'#message'),/the current reading stays on this PC/i);
    assert.doesNotMatch(await textOf(p,'#message'),/copy link/i);
    await p.goBack();
    await p.locator('#pc-overview h3').waitFor();
    assert.equal(await p.locator('#share').isDisabled(),true);
  });

  test(engine+' preserves a paused replay, chapter, warning, clock and chosen test',async t=>{
    const {p}=await visit(t,engine);
    await go(p,'','.first-trace');
    assert.equal(await p.locator('[data-level=student]').getAttribute('aria-pressed'),'true');
    assert.deepEqual(await p.locator('.home-graph .measure b').allTextContents(),['+599 ms','+250 ms']);
    await button(p,'After commitment').click();
    assert.deepEqual(await p.locator('.home-graph .measure b').allTextContents(),['+599 ms','+599 ms']);
    assert.match((await copy(p)).hash,/comparison=after/);
    await p.locator('.hero-actions .primary-action').click();
    const view=p.locator('[data-lab=straight-stop]');await view.waitFor();
    assert.match(await p.getByLabel('Schedule',{exact:true}).inputValue(),/renewal_after_commit/);
    assert.deepEqual(await view.locator('.measure b').allTextContents(),['+599 ms','+599 ms']);
    await button(p,'Before commitment').click();
    await opt(p,'Inspect events from','candidate');
    await button(p,'First zero').click();
    assert.deepEqual(await view.locator('.measure b').allTextContents(),['+599 ms','+250 ms']);
    assert.match(await textOf(p,'.event-focus'),/\+250 ms/);
    const original=await stateOf(p);
    await button(p,'Previous').click();assert.notDeepEqual(await stateOf(p),original);
    await button(p,'Next').click();assert.deepEqual(await stateOf(p),original);
    await p.locator('a[href="#topic=straight-stop&section=checks"]').first().click();
    const values=await textOf(p,'#read-checks');
    for(const score of ['8/15','15/15','5/6','6/6','0/2'])assert.ok(values.includes(score),score);
    const warnings=await p.locator('.warning-label').count();assert.ok(warnings);
    const startTop=(await p.locator('#read-checks').boundingBox()).y;
    for(const n of ['engineering','student','engineering']){
      await level(p,n);
      assert.deepEqual(await stateOf(p),original);
      assert.equal(await p.locator('.warning-label').count(),warnings);
      assert.match(await textOf(p,'.event-focus'),/\+250 ms/);
      assert.equal(await button(p,'Play').count(),1);
      await stable(p,'#read-checks');
      assert.ok(Math.abs((await p.locator('#read-checks').boundingBox()).y-startTop)<3,'Keep the heading in place');
    }
    const shared=await copy(p);
    assert.match(shared.hash,/section=checks/);assert.match(shared.hash,/edition=engineering/);
    await go(p,'#files','#files');await p.goBack();
    await view.waitFor();assert.deepEqual(await stateOf(p),original);
    await p.goForward();await p.locator('#files').waitFor();
    await go(p,shared.hash,'[data-lab=straight-stop]');
    await p.reload();await view.waitFor();
    assert.deepEqual(await stateOf(p),original);await stable(p,'#read-checks');
    await button(p,'Reset').click();assert.notDeepEqual(await stateOf(p),original);
    await go(p,'#tests','.test-list');
    await opt(p,'Run result','skipped');
    const count=await p.locator('.test-row').count();assert.ok(count>0&&count<tests.modules.length);
    await level(p,'student');
    assert.equal(await p.getByLabel('Run result',{exact:true}).inputValue(),'skipped');
    assert.equal(await p.locator('.test-row').count(),count);
    assert.match((await copy(p)).hash,/status=skipped/);
    const mod=tests.modules.find(m=>m.tests.some(r=>r.history?.some(h=>h.status==='skipped')));
    const item=mod.tests.find(r=>r.history?.some(h=>h.status==='skipped'));
    await p.getByLabel('Filter tests').fill(item.name);
    await p.locator('a.test-hit').filter({hasText:item.name}).first().click();
    await p.locator('.focus-test').waitFor();
    assert.match(await textOf(p,'.focus-test'),/Windows[\s\S]+skipped[\s\S]+Linux[\s\S]+passed/);
    await level(p,'engineering');
    assert.equal(await textOf(p,'.focus-test h2'),item.name);
    assert.match((await copy(p)).hash,new RegExp('line='+item.line+'(&|$)'));
    await p.goBack();await p.locator('.test-list').waitFor();
    assert.equal(await p.getByLabel('Filter tests').inputValue(),item.name);
  });
}

for(const engine of ['chromium','webkit']) {
  test(engine+' old addresses, delayed tree, section, text bytes, stale cache and error paths',async t=>{
    const name='Extra folder/MiXeD 機械.md',big='Extra folder/length.txt';
    const {p,net,calls}=await visit(t,engine,'delay',1024,[
      {type:'blob',path:name,size:250,sha:'6'.repeat(40)},
      {type:'blob',path:big,size:1024*1024+1,sha:'7'.repeat(40)}
    ]);
    const original='# 畫面\n\n[blocked](javascript:void(0)) ![none](https://example.invalid/example.png)\n\n<script>document.body.textContent="replaced"</script>\n';
    net.raw.set(name,original);
    const first=forFile('robot_control/LEARN.md')+'&section=1-run-one-experiment';
    const second=forFile('robot_control/TIMELINE.md')+'&section=navigation-versions';
    await go(p,first,'#section-1-run-one-experiment');
    await stable(p,'#section-1-run-one-experiment');
    await go(p,second,'#section-navigation-versions');await stable(p,'#section-navigation-versions');
    assert.equal(net.waiting,true);net.mode='fresh';net.release();
    await p.waitForFunction(()=>document.getElementById('sync-label').textContent.startsWith('GitHub'));
    assert.equal(new URL(p.url()).hash,second);
    assert.equal(await textOf(p,'#file-name'),'TIMELINE.md');
    await stable(p,'#section-navigation-versions');
    assert.match(await p.locator('#github-file').getAttribute('href'),new RegExp('/'+sha+'/robot_control/TIMELINE.md'));
    await p.locator('#source-tab').click();
    const source=await copy(p);assert.match(source.hash,/view=source/);
    assert.ok(!source.hash.includes('section='));
    await p.reload();
    await p.locator('#file-content pre').waitFor();
    assert.equal(await p.locator('#file-content pre').textContent(),read('robot_control/TIMELINE.md').toString());
    await go(p,forFile(name),'#section-畫面');
    assert.equal(await p.locator('#file-content img,#file-content script,#file-content a').count(),0);
    assert.equal(await p.locator('#download').getAttribute('href'),raw+escapePath(name));
    await p.locator('#source-tab').click();
    assert.equal(await p.locator('#file-content pre').textContent(),original);
    await go(p,forFile(big),'#notice');assert.match(await textOf(p,'#notice'),/1 MB/);
    assert.ok(!calls.includes(raw+escapePath(big)));
    await go(p,forFile('renamed guide.md'),'#notice');
    await p.waitForFunction(()=>document.getElementById('file-name').textContent==='renamed guide.md');
    assert.match(await textOf(p,'#notice'),/unavailable|moved/i);
    assert.equal(await p.locator('#download').isVisible(),false);
    assert.ok(!calls.some(url=>url.includes('renamed%20guide.md')));
    await go(p,forFile('robot_control/LEARN.md')+'&section=former-id','#section-1-run-one-experiment');
    assert.match(await textOf(p,'#notice'),/heading has moved|section ID/);
    net.mode='snapshot';
    // Finish the failed request before reload. WebKit can report a canceled
    // cross-origin fetch as a page error when the Inspector aborts it at unload.
    await go(p,forFile(name));
    await p.waitForFunction(title=>document.getElementById('file-name').textContent===title&&
      document.getElementById('file-content').textContent.includes('unavailable'),path.basename(name));
    assert.equal(await p.locator('#file-content pre').count(),0);
    await p.reload();
    await p.waitForFunction(()=>document.getElementById('sync-label').textContent.startsWith('Cached listing'));
    await p.locator('#notice').waitFor();
    assert.match(await textOf(p,'#file-content'),/unavailable/i);
    assert.match(await textOf(p,'#sync-label'),/\d{4}-\d\d-\d\d/);
    await go(p,first,'#section-1-run-one-experiment');
    assert.match(await textOf(p,'#file-meta'),/Site copy/);
    for(const pathname of ['robot_control/navigation-v37/RESULTS.md','archive/README.md',
      files.find(f=>f.path.includes(' ')&&f.path.startsWith('archive/readable/')&&f.path.endsWith('.md')).path,
      files.find(f=>/[^\x00-\x7f]/.test(f.path)&&f.path.endsWith('.md')).path]) {
      await go(p,forFile(pathname)+'&view=source');
      await p.waitForFunction(title=>document.getElementById('file-name').textContent===title&&
        document.querySelector('#file-content pre')&&document.getElementById('file-content').getAttribute('aria-busy')==='false',path.basename(pathname));
      assert.equal(await p.locator('#file-content pre').textContent(),read(pathname).toString(),pathname);
    }
    const html=files.find(f=>f.path.startsWith('archive/sources/')&&f.path.endsWith('/index.html')).path;
    await go(p,forFile(html));
    await p.waitForFunction(()=>document.getElementById('file-name').textContent==='index.html'&&document.querySelector('#file-content pre'));
    assert.equal(await p.locator('#file-content iframe,#file-content script,#file-content form').count(),0);
    await p.locator('#source-tab').click();
    assert.equal(await p.locator('#file-content pre').textContent(),read(html).toString());
    assert.match(await p.locator('#download').getAttribute('download'),/\.html\.txt$/);
  });
  test(engine+' scoped search, safe sharing, filters, keyboard and mobile library',async t=>{
    const {p,calls,net}=await visit(t,engine,'snapshot',390);
    const nonce=randomUUID();
    await go(p,'#home','.hero-actions');
    await p.keyboard.press('/');
    await p.locator('#query').fill(nonce);
    assert.match(await textOf(p,'#result-count'),/^0 /);
    await p.keyboard.press('Escape');await p.locator('#finder').waitFor({state:'hidden'});
    await p.locator('#menu').tap();await p.getByRole('navigation',{name:'Main'}).getByText('Simulations',{exact:true}).tap();
    await p.locator('#page .filterline button').nth(1).tap();
    const filter=new URLSearchParams((await copy(p)).hash.slice(1)).get('group');assert.ok(filter);
    await level(p,'engineering');assert.ok(new URL(p.url()).hash.startsWith('#simulations&'));
    await p.reload();
    await p.locator('.filterline').waitFor();
    assert.equal(await textOf(p,'.filterline [aria-pressed=true]'),filter);
    await p.locator('#find').tap();await p.locator('#query').fill('missing-scan');
    await p.locator('#results a[href="#topic=missing-scan"]').first().tap();
    await p.locator('[data-lab=missing-scan]').waitFor();
    await button(p,'5 misses').tap();await button(p,'Return or deadline').tap();
    assert.match(await textOf(p,'.lab-stage'),/FAULT_STOP · 3\.0 s/);
    const saved=await copy(p);assert.ok(!saved.href.includes(nonce));
    await p.locator('.reading-links a[href="#files"]').tap();
    await p.locator('#file-list-toggle').tap();
    await p.locator('#search').fill('LEARN.md');
    await p.locator('#file-tree a[href="#file=robot_control%2FLEARN.md"]').first().tap();
    await p.locator('#section-1-run-one-experiment').waitFor();
    assert.equal(await p.locator('#file-list-toggle').getAttribute('aria-expanded'),'false');
    await p.locator('#search').fill(nonce);assert.equal(await p.locator('#file-tree a').count(),0);
    net.mode='fresh';await p.locator('#refresh').click();
    await p.waitForFunction(()=>document.getElementById('sync-label').textContent.startsWith('GitHub'));
    net.mode='snapshot';await p.locator('#refresh').click();
    await p.waitForFunction(()=>document.getElementById('sync-label').textContent.startsWith('Cached listing'));
    await p.waitForFunction(()=>document.getElementById('file-content').getAttribute('aria-busy')==='false');
    const result=await copy(p);
    assert.ok(!result.href.includes(nonce));
    assert.ok(!calls.some(url=>url.includes(nonce)));
    assert.equal(await p.evaluate(q=>JSON.stringify(localStorage).includes(q)||JSON.stringify(sessionStorage).includes(q),nonce),false);
    assert.equal(await p.locator('form').count(),0);
    await go(p,saved.hash,'[data-lab=missing-scan]');
    assert.match(await textOf(p,'.lab-stage'),/FAULT_STOP · 3\.0 s/);
  });
}

for(const engine of ['chromium','webkit']) {
  test(engine+' school collection, controls, clocks and drawings for every interactive study',{timeout:180000},async t=>{
    const {p}=await visit(t,engine);
    const seen=new Set();
    async function lab(key) {
      await go(p,'#topic='+key,'[data-lab="'+key+'"] .lab-stage > *');
      seen.add(key);
    }
    const press=label=>button(p,label).tap();
    const content=()=>textOf(p,'.lab-stage');
    const clock=()=>textOf(p,'.play-status');
    const choose=(label,value)=>opt(p,label,value);
    await go(p,'#topic=school-lab','.lab-menu');
    const school=registry.topics.find(r=>r.id==='school-lab');
    assert.equal(school.related.length,8);
    assert.deepEqual(await p.locator('.lab-menu a').evaluateAll(a=>a.map(n=>n.hash)),school.related.map(k=>'#topic='+k));
    for(const id of school.related) {
      await p.locator('.lab-menu a[href="#topic='+id+'"]').tap();
      await p.locator('[data-lab="'+id+'"] .lab-stage').waitFor();
      const back=p.locator('#page a[href="#topic=school-lab"]').first();
      await back.tap();await p.locator('.lab-menu').waitFor();
    }
    await lab('stop-distance');
    const traveled=()=>p.locator('.lab-stage .big-figure').allTextContents();
    assert.match(await clock(),/^0\.80 s/);
    assert.deepEqual(await traveled(),['3.20 mm','3.20 mm']);
    await press('First fault');assert.match(await clock(),/^1\.04 s/);assert.match(await content(),/Distance over budget/);
    await press('Final sample');assert.deepEqual(await traveled(),['22.96 mm','54.96 mm']);
    await choose('Movie comparison','hazard');
    assert.match(await clock(),/^0\.60 s/);
    assert.match(await content(),/Start refused/);
    await press('Final sample');assert.deepEqual(await traveled(),['22.96 mm','—']);
    await p.locator('#experiment details summary').tap();
    assert.equal(await p.locator('[aria-label="Recorded Stop movie samples"] tbody tr').count(),100);
    await lab('manual-stop');await press('Late write');
    assert.match(await content(),/\+654 ms/);
    await press('One more ms');assert.match((new URL(p.url())).hash,/305_all_missing/);
    await lab('morning-scan-alignment');await press('Hidden restart');
    assert.match(await content(),/Window 5 · Scan 6[\s\S]+Covered[\s\S]+restart[\s\S]+12 → 13/);
    await press('Timing uncertainty');assert.match(await content(),/Window 5 · Scan 3[\s\S]+Uncertain/);
    await lab('scan-timing');await press('0 μs');assert.match(await content(),/0 \/ 12/);
    await press('−1 μs');assert.match(await content(),/12 \/ 12/);
    await lab('camera-repeated-patterns');await choose('Repeating texture shift',1);
    assert.match(await content(),/0\.000 px/);await choose('Repeating texture shift',17);
    assert.match(await content(),/16\.000 px/);
    await lab('camera-recovery');await press('Scene cut');
    const firstBreak=await clock();await press('First fit after break');assert.notEqual(await clock(),firstBreak);
    await press('First break');assert.equal(await clock(),firstBreak);
    await lab('sensor-agreement');await press('Broken chain');await choose('Virtual room','doorway');
    assert.match(await content(),/Part of the camera timeline is lost/);
    assert.equal(await p.locator('[aria-label="Camera attempts"] tbody tr').count(),5);
    await lab('hidden-post');
    const gap=await content();for(const mark of ['30.41 mm','1.07 mm','Contact at 2840 ms'])assert.ok(gap.includes(mark),mark);
    await choose('Inspect feed','two_late');await press('Next');assert.match(await clock(),/ms · .+ mm/);
    await choose('Seed',83);assert.notEqual(await content(),gap);
    await lab('braking-feedback');
    await press('First settled verdict');assert.match(await clock(),/^1180 ms/);
    assert.match(await content(),/12\.48 mm/);
    await press('Last model motion');assert.match(await clock(),/^1440 ms/);
    await lab('toy-stop');await choose('Initial speed',300);await choose('Delay',400);await choose('Deceleration',600);
    assert.match(await content(),/195\.00 mm/);await choose('Initial speed',0);
    assert.match(await content(),/0\.00 mm/);
    await lab('missing-scan');await press('4 misses');await press('Return or deadline');
    assert.match(await clock(),/^2\.8 s/);assert.doesNotMatch(await content(),/FAULT_STOP · 2\.8 s/);
    await press('5 misses');await press('Return or deadline');
    assert.match(await content(),/FAULT_STOP · 3\.0 s/);
    await lab('straight-stop');await press('After commitment');
    const start=await stateOf(p);await press('Next');assert.notDeepEqual(await stateOf(p),start);
    await press('Previous');assert.deepEqual(await stateOf(p),start);
    await lab('virtual-route');await choose('Conditions','nominal');await choose('Room','lounge');
    await choose('Run','operator-stop');await press('Jump to Stop');
    assert.match(await clock(),/^2000 ms/);assert.equal(await button(p,'Jump to missed scan').isDisabled(),true);
    await pauseAt(p,65);assert.match(await clock(),/^2600 ms/);
    await lab('policy-replay');await choose('Room','doorway');await choose('Seed',83);await choose('Route A','v34');
    await pauseAt(p,12);assert.match(await clock(),/^2\.4 s/);
    const current=await stateOf(p);
    assert.deepEqual(current.slice(0,4),['doorway','83','v34','v37']);
    await level(p,'engineering');assert.deepEqual(await stateOf(p),current);
    await press('Play');await level(p,'student');
    await p.waitForFunction(()=>Number(document.querySelector('#experiment input').value)>12);
    await press('Pause');
    const savedState=await stateOf(p),saved=await copy(p);
    await p.reload();await p.locator('[data-lab=policy-replay] .lab-stage').waitFor();
    assert.deepEqual(await stateOf(p),savedState);
    assert.equal(await button(p,'Play').count(),1);assert.match(saved.hash,/seed=83/);
    await lab('brush-width');await choose('Study','hour');await choose('Minute',5);
    assert.match(await content(),/300 s/);assert.match(await content(),/25\.35%/);
    await lab('sweep-fit');
    const totals=()=>p.locator('.lab-stage .measure b').allTextContents();
    assert.deepEqual(await totals(),['557 / 597','568 / 597']);
    await press('Dining turn');assert.deepEqual(await totals(),['0 / 17','0 / 17']);
    await choose('Room','doorway');assert.deepEqual(await totals(),['16 / 17','17 / 17']);
    await press('Doorway at rest');
    assert.deepEqual(await p.locator('.lab-stage > dl dd').allTextContents(),['48','3','3']);
    await choose('Range noise',0);assert.deepEqual(await totals(),['1 / 1','1 / 1']);
    await press('Compare reflections');assert.deepEqual(await totals(),['10 / 261','11 / 261']);
    await press('Repeat noise');assert.deepEqual(await totals(),['551 / 597','539 / 597']);
    assert.match(await content(),/26[\s\S]+14[\s\S]+0 \/ 261/);
    const edgeState=await stateOf(p);
    await level(p,'engineering');assert.deepEqual(await stateOf(p),edgeState);
    await p.reload();await p.locator('[data-lab=sweep-fit] .lab-stage').waitFor();
    assert.deepEqual(await stateOf(p),edgeState);
    await choose('Noise draws','original');assert.deepEqual(await totals(),['557 / 597','540 / 597']);
    assert.match(await content(),/527[\s\S]+4\.014 mm[\s\S]+4\.004 mm/);
    await lab('layout');await choose('Design','proposal');await choose('View','side');
    assert.match(await content(),/103 parts/);
    const part=await p.getByLabel('Inspect part',{exact:true}).inputValue();
    await press('Next part');assert.notEqual(await p.getByLabel('Inspect part',{exact:true}).inputValue(),part);
    await press('Previous part');assert.equal(await p.getByLabel('Inspect part',{exact:true}).inputValue(),part);
    await choose('Design','legacy');assert.match(await content(),/17 parts/);
    assert.deepEqual([...seen].sort(),registry.topics.filter(q=>q.view).map(q=>q.id).sort());
    await p.locator('.reading-links a[href="#files"]').tap();await p.locator('#file-name').waitFor();
  });
}

for (const engine of ['chromium','webkit']) {
  test(engine+' study and platform filters use the same observed run',async t=>{
    const {p}=await visit(t,engine,'snapshot',768);
    await go(p,'#tests','.test-list');
    const count=()=>textOf(p,'.test-count');
    assert.match(await count(),/132 files · 1,129 Python tests · 3 named scenarios · 12 entry points · 7 support files/);
    await opt(p,'Study','school-offline');
    assert.match(await count(),/1,115 Python tests/);
    await opt(p,'Platform','Windows');
    await opt(p,'Run result','skipped');
    assert.match(await count(),/15 Python tests/);
    assert.equal(await p.locator('a.test-hit').count(),15);
    await opt(p,'Platform','Linux');
    assert.match(await count(),/^0 files/);
    await opt(p,'Run result','passed');
    assert.match(await count(),/15 Python tests/);
    const saved=await copy(p);
    for(const token of ['platform=Linux','status=passed','study=school-offline'])assert.ok(saved.hash.includes(token));
    await opt(p,'Study','phase-1-unit');assert.match(await count(),/^0 files/);
    await opt(p,'Platform','Windows');
    assert.match(await count(),/11 files · 115 Python tests/);
    await level(p,'engineering');
    assert.match(await count(),/11 files · 115 Python tests/);
    await go(p,saved.hash,'.test-count');
    await p.waitForFunction(()=>document.querySelector('.test-count')?.innerText.includes('15 Python tests')&&
      document.querySelector('[aria-label=Platform]').value==='Linux');
    await p.reload();await p.locator('.test-count').waitFor();assert.match(await count(),/15 Python tests/);
    await button(p,'Clear filters').click();
    await opt(p,'Run result','unverified');
    assert.match(await count(),/3 named scenarios · 2 entry points/);
    await opt(p,'Run result','failed');assert.equal(await count(),'0 files');
    assert.match(await textOf(p,'.test-list'),/cannot (prove|establish)/);
    await go(p,'#test='+encodeURIComponent(tests.modules[0].path)+'&line=999999','#page .notice');
    assert.match(await textOf(p,'#page .notice'),/listed check|no indexed test/);
  });

  test(engine+' rapid seeking keeps the visible event and final address',async t=>{
    const {p}=await visit(t,engine,'snapshot',820);
    await go(p,'#topic=straight-stop&section=experiment','.event-focus');
    const output=await p.evaluate(()=>{
      const el=document.querySelector('#experiment input[type=range]');
      const replace=history.replaceState.bind(history);
      let calls=0;
      history.replaceState=(...args)=>{calls++;return replace(...args);};
      for(let i=0;i<155;i++){
        el.value=i%(Number(el.max)+1);
        el.dispatchEvent(new Event('input',{bubbles:true}));
      }
      history.replaceState=replace;
      return {step:el.value,calls};
    });
    assert.ok(output.calls<=1,'Avoid one browser-history write per input');
    await p.waitForFunction(value=>new URLSearchParams(location.hash.slice(1)).get('step')===value,output.step);
    const event=await textOf(p,'.event-focus');
    await level(p,'engineering');await level(p,'student');
    assert.equal(await textOf(p,'.event-focus'),event);
    const url=await copy(p);
    assert.equal(new URLSearchParams(url.hash.slice(1)).get('step'),output.step);
    await p.reload();await p.locator('.event-focus').waitFor();
    assert.equal(await textOf(p,'.event-focus'),event);
    await pauseAt(p,1);
    await go(p,'#simulations','.chapter');
    await p.waitForTimeout(275);
    assert.equal(new URL(p.url()).hash,'#simulations');
  });

  test(engine+' large active files, directory links and paired source context',async t=>{
    const {p}=await visit(t,engine,'snapshot',834);
    const large=files.find(f=>/\.(?:html|js)$/i.test(f.path)&&f.size>1024*1024);
    assert.ok(large);
    await go(p,forFile(large.path),'#notice');
    for (const n of ['engineering','student']) {
      await level(p,n);
      assert.match(await textOf(p,'#notice'),/1 MB.*GitHub/);
      assert.doesNotMatch(await textOf(p,'#notice'),/Raw file/);
      assert.equal(await p.locator('#download').isVisible(),false);
    }
    const path='robot_control/navigation-v37/RESULTS.md';
    await go(p,forFile(path),'#file-content h1');
    const block=registry.topics.find(t=>t.id==='navigation-v37').sections.find(s=>s.id==='scores');
    for(const n of ['student','engineering']) {
      await level(p,n);
      const text=block[n].replace(/\{([a-z_0-9]+)\}/gi,(_,key)=>block.facts[key]);
      assert.equal(await p.locator('#file-context p').textContent(),text);
    }
    await p.locator('#file-context a[href="#topic=navigation-v37&section=scores"]').first().click();
    await stable(p,'#read-scores');
    const folder='robot_control/navigation-v37/';
    await go(p,'#files&folder='+encodeURIComponent(folder),'#file-tree');
    await p.waitForFunction(f=>document.querySelector('#search').value===f,folder);
    assert.equal(await p.locator('#file-tree a').count(),files.filter(f=>f.path.startsWith(folder)).length);
    assert.equal(new URLSearchParams((await copy(p)).hash.slice(1)).get('folder'),folder);
    await p.reload();
    await p.waitForFunction(f=>document.querySelector('#search').value===f,folder);
    await p.locator('#search').fill('RESULTS.md');
    assert.equal(new URLSearchParams(new URL(p.url()).hash.slice(1)).has('folder'),false);
    await go(p,forFile('notebook/README.md'));
    const update=p.locator('#file-content a[href="#topic=updating"]');
    await update.waitFor();
    assert.equal(await p.locator('#file-content a[href="#topic=code-reference"]').count(),1);
    await update.click();
    await p.locator('#read-write').waitFor();
    for(const d of ['dashboard/REPOSITORY-README.md','handbook/code/dashboard/REPOSITORY-README.md']) {
      await go(p,forFile(d));
      await p.waitForFunction(()=>document.getElementById('file-name').textContent==='REPOSITORY-README.md'&&
        document.querySelector('#file-content a[href^="#file=robot_control"]'));
    }
  });
}

for(const engine of ['chromium','webkit']){
  for(const arrival of ['fresh','delay'])test(engine+' reviewed source wins over a changed '+arrival+' GitHub blob',async t=>{
    const path='robot_control/LEARN.md';
    const bound=files.find(f=>f.path===path);
    const {p,net,calls}=await visit(t,engine,arrival,1024,[
      {path,type:'blob',mode:'100644',sha:'b'.repeat(40),size:2*1024*1024}
    ]);
    net.raw.set(path,'A different version which is not the lesson.');
    await go(p,forFile(path)+'&section=1-run-one-experiment','#section-1-run-one-experiment');
    if(arrival==='delay') {
      assert.equal(net.waiting,true);
      net.mode='fresh';net.release();
    }
    await p.waitForFunction(()=>document.getElementById('sync-label').textContent.startsWith('GitHub'));
    await stable(p,'#section-1-run-one-experiment');
    assert.match(await textOf(p,'#file-meta'),/Site copy/);
    assert.ok((await textOf(p,'#file-version')).includes(bound.sha.slice(0,12)));
    assert.match(await textOf(p,'#file-version'),/Different GitHub version 3333333/);
    assert.match(await textOf(p,'#github-file'),/Compare GitHub/);
    assert.ok((await p.locator('#github-file').getAttribute('href')).includes(sha));
    await p.locator('#source-tab').click();
    assert.equal(await p.locator('#file-content pre').textContent(),read(path).toString());
    assert.match(await p.locator('#download').getAttribute('href'),/^blob:/);
    assert.equal(await p.locator('#download').getAttribute('download'),'LEARN.md');
    assert.ok(!calls.includes(raw+escapePath(path)));
    await level(p,'engineering');
    assert.equal(await p.locator('#file-content pre').textContent(),read(path).toString());
    // A stale site file must never fall through to a different revision.
    await p.route(base+escapePath(path),r=>r.fulfill({body:'Wrong snapshot',contentType:'text/plain'}));
    await p.locator('#refresh').click();
    await p.waitForFunction(()=>document.getElementById('notice').textContent.includes('reviewed Git blob'));
    assert.equal(await p.locator('#download').isVisible(),false);
    assert.doesNotMatch(await textOf(p,'#file-content'),/Wrong snapshot|different version/);
    assert.ok(!calls.includes(raw+escapePath(path)));
  });

  test(engine+' a second bookmark seeks an existing movie and restores history',async t=>{
    const movie=registry.movies.find(m=>m.path.endsWith('Argus-Stop-1.mp4'));
    const {p}=await visit(t,engine,'snapshot',820);
    const hash=forFile(movie.path);
    const at=async n=>p.waitForFunction(n=>{
      const v=document.querySelector('#file-content video');
      return v?.readyState>=1&&!v.seeking&&Math.abs(v.currentTime-n)<.12&&
        Math.abs(Number(new URLSearchParams(location.hash.slice(1)).get('t'))-n)<.12;
    },n);
    await go(p,hash+'&t=0.4','#file-content video');
    await at(.4);
    const player=await p.locator('#file-content video').elementHandle();
    await go(p,hash+'&t=1.5');
    await at(1.5);
    assert.ok(await player.evaluate(v=>v===document.querySelector('#file-content video')&&v.paused));
    for(let i=0;i<3;i++){
      await p.goBack();await at(.4);
      assert.equal(new URLSearchParams(new URL(p.url()).hash.slice(1)).get('t'),'0.4');
      await p.goForward();await at(1.5);
      assert.equal(new URLSearchParams(new URL(p.url()).hash.slice(1)).get('t'),'1.5');
    }
    await level(p,'engineering');await at(1.5);
    await go(p,hash+'&t=0');await at(0);
    assert.ok(await player.evaluate(v=>v===document.querySelector('#file-content video')&&v.paused));
  });
}

for (const engine of ['chromium','webkit']) {
  test(engine+' find literal text within the open source without sharing the query',async t=>{
    const {p,calls}=await visit(t,engine,'snapshot',390);
    const path='robot_control/LEARN.md',q='[',nonce=randomUUID();
    await go(p,forFile(path)+'&view=source','#file-content pre');
    const source=await p.locator('#file-content pre').textContent();
    const expected=source.split(q).length-1;
    assert.ok(expected>=2);
    await p.locator('#find-in-file').tap();
    await p.locator('#file-query').fill(q);
    const count=()=>textOf(p,'#file-matches');
    assert.equal(await count(),'1 / '+expected);
    await p.locator('#file-query').press('Enter');assert.equal(await count(),'2 / '+expected);
    await p.locator('#file-query').press('Shift+Enter');assert.equal(await count(),'1 / '+expected);
    await p.locator('#prev-match').tap();assert.equal(await count(),expected+' / '+expected);
    await level(p,'engineering');assert.equal(await count(),expected+' / '+expected);
    const found=await p.evaluate(()=>window.CSS?.highlights?.has('argus-match')||getSelection().toString()==='[');
    assert.ok(found);
    assert.equal(await p.locator('#file-content pre').textContent(),source);
    await p.locator('#file-query').fill(nonce);
    assert.equal(await count(),'No matches');
    assert.ok(!p.url().includes(nonce)&&!calls.some(url=>url.includes(nonce)));
    assert.ok(!(await copy(p)).href.includes(nonce));
    await p.locator('#file-query').press('Escape');
    assert.equal(await p.locator('#file-query').inputValue(),'');
    assert.equal(await p.locator('#file-find-bar').isHidden(),true);
    await go(p,forFile('robot_control/TIMELINE.md')+'&view=source','#file-content pre');
    assert.equal(await p.locator('#file-query').inputValue(),'');
  });
}

for(const engine of ['chromium','webkit']){
  test(engine+' missing catalog keeps the guide on reviewed text and data',async t=>{
    const name='robot_control/LEARN.md',sample='notebook/data/straight-stop.json';
    const {p,net,calls}=await visit(t,engine,'fresh',834,[name,sample].map(path=>({
      path,type:'blob',mode:'100644',sha:'b'.repeat(40),size:640
    })));
    net.blockLocal.push(base+'catalog.json');
    net.raw.set(name,'A different lesson.');
    net.raw.set(sample,'{}');
    await go(p,forFile(name));
    await p.locator('#file-content[aria-busy="false"]').waitFor();
    assert.match(await textOf(p,'#file-version'),/Different GitHub version 3333333/);
    await p.locator('#source-tab').click();
    assert.equal(await p.locator('#file-content pre').textContent(),read(name).toString());
    await go(p,'#topic=straight-stop','[data-lab=straight-stop] .measure b');
    assert.deepEqual(await p.locator('#experiment .measure b').allTextContents(),['+599 ms','+250 ms']);
    await go(p,forFile(sample)+'&view=source','#file-content pre');
    assert.equal(await p.locator('#file-content pre').textContent(),read(sample).toString());
    for(const path of [name,sample])assert.ok(!calls.includes(raw+escapePath(path)));
  });
  test(engine+' changed event bytes cannot enter either the replay or its source',async t=>{
    const path='notebook/data/straight-stop.json', url=base+path;
    const {p}=await visit(t,engine);
    // One clock step differs. The record is still valid JSON with the original length.
    const original=read(path).toString();
    const schedule='"renewal_before_commit_both_stops_lost":';
    const start=original.indexOf(schedule);
    assert.ok(start>0);
    const body=original.slice(0,start)+original.slice(start).replace('"ms":90,','"ms":91,');
    assert.equal(body.length,original.length);
    assert.notDeepEqual(JSON.parse(body),JSON.parse(original));
    await p.route(url,r=>r.fulfill({body,contentType:'application/json'}));
    await go(p,'#topic=straight-stop','#read-before');
    await p.waitForFunction(()=>document.querySelector('#experiment button'));
    assert.equal(await p.locator('#experiment input[type=range]').count(),0);
    assert.equal(await button(p,'Retry example').count(),1);
    const hold=await p.locator('.warning-label').allTextContents();
    assert.ok(hold.includes('HOLD'));
    await level(p,'engineering');
    assert.deepEqual(await p.locator('.warning-label').allTextContents(),hold);
    assert.match(await textOf(p,'#experiment'),/reviewed|verified/i);
    await go(p,forFile(path)+'&view=source','#notice');
    assert.match(await textOf(p,'#notice'),/reviewed Git blob/);
    assert.equal(await p.locator('#file-content pre').count(),0);
    assert.equal(await p.locator('#download').getAttribute('href'),null);
    await go(p,'#topic=straight-stop','#experiment button');
    await p.unroute(url);
    await button(p,'Retry example').click();
    await opt(p,'Inspect events from','candidate');
    await button(p,'First zero').click();
    assert.match(await textOf(p,'.event-focus'),/\+250 ms/);
    await go(p,forFile(path)+'&view=source','#file-content pre');
    assert.equal(await p.locator('#file-content pre').textContent(),original);
  });
  test(engine+' a mixed release cannot show unverified tests, code or traces',async t=>{
    const {p}=await visit(t,engine);
    for (const path of ['notebook/data/tests.json','notebook/data/code.json','robot_control/navigation-v31/stop-study/lag.json']) {
      await p.route(base+path,r=>r.fulfill({body:read(path).toString()+' ',contentType:'application/json'}));
    }
    await go(p,'#tests','#page .page-head h1');
    assert.equal(await p.locator('.test-row').count(),0);
    assert.match(await textOf(p,'#page'),/check the test index/i);
    await go(p,'#topic=code-reference','.reading');
    assert.equal(await p.locator('a.source-path').count(),0);
    assert.match(await textOf(p,'.reading'),/check the source index/i);
    await go(p,'#topic=stop-distance','#experiment button');
    assert.equal(await button(p,'Retry example').count(),1);
    await go(p,'#topic=straight-stop','[data-lab=straight-stop] .measure b');
    assert.deepEqual(await p.locator('#experiment .measure b').allTextContents(),['+599 ms','+250 ms']);
  });
}

for (const engine of ['chromium','webkit']) {
  test(engine+' a replay opens while three optional indexes are stalled',async t=>{
    const {p}=await visit(t,engine);
    let resume;
    const hold=new Promise(resolve=>{resume=resolve;});
    const waiting=new Set();
    try {
      for (const path of ['catalog.json','notebook/data/tests.json','notebook/data/code.json']) {
        await p.route(base+path,route=>{
          waiting.add(path);return hold.then(()=>route.fulfill({body:read(path),contentType:'application/json'}));
        });
      }
      await go(p,'#topic=straight-stop');
      const range=p.locator('#experiment input[type=range]');
      await range.waitFor({timeout:4300});
      assert.equal(waiting.size,3);
      await opt(p,'Inspect events from','candidate');
      await button(p,'First zero').click();
      const saved=await stateOf(p);
      await level(p,'engineering');
      await p.locator('a[href="#topic=straight-stop&section=checks"]').first().click();
      await stable(p,'#read-checks');
      resume();
      await p.waitForFunction(()=>document.getElementById('sync-label').textContent.startsWith('Site snapshot'));
      await stable(p,'#read-checks');
      assert.deepEqual(await stateOf(p),saved);
      assert.match(await textOf(p,'.event-focus'),/\+250 ms/);
      await go(p,'#tests','.test-row');
      assert.equal(await p.locator('.test-row').count(),tests.modules.length);
    } finally {resume();}
  });
  test(engine+' reviewed Raw file matches the preview after a site update',async t=>{
    const {p}=await visit(t,engine);
    for(const name of ['robot_control/LEARN.md','notebook/data/straight-stop.json']) {
      const url=base+escapePath(name);
      let repeated=0;
      await go(p,forFile(name)+'&view=source');
      await p.waitForFunction(label=>document.getElementById('file-name').textContent===label &&
        document.querySelector('#file-content[aria-busy="false"] pre'),name.split('/').pop());
      assert.equal(await p.locator('#file-content pre').textContent(),read(name).toString());
      assert.match(await p.locator('#download').getAttribute('href'),/^blob:/);
      await p.route(url,r=>{repeated++;return r.fulfill({body:'New revision',contentType:'application/octet-stream'});});
      const [saved]=await Promise.all([p.waitForEvent('download'),p.locator('#download').click()]);
      assert.equal(await saved.failure(),null);
      assert.equal(repeated,0);
      assert.equal(saved.suggestedFilename(),name.split('/').pop());
      assert.ok(fs.readFileSync(await saved.path()).equals(read(name)));
      await saved.delete();
    }
  });
}

for (const engine of ['chromium','webkit']) {
  test(engine+' late catalog cannot certify an earlier unverified response',{timeout:30000},async t=>{
    const name='notebook/edition-report.json';
    const catalogued=files.find(f=>f.path===name);
    const {p}=await visit(t,engine,'fresh',1024,[{...catalogued,sha:'5'.repeat(40)}]);
    let listReady,requestStarted,respond,finish;
    const catalogHold=new Promise(done=>{listReady=done;});
    const oldRequest=new Promise(done=>{requestStarted=done;});
    const oldData=new Promise(done=>{respond=done;});
    const completed=new Promise(done=>{finish=done;});
    await p.route(base+'catalog.json',async route=>{
      await catalogHold;return route.fulfill({body:read('catalog.json'),contentType:'application/json'});
    });
    await p.route(raw+name,async route=>{
      requestStarted();
      await oldData;
      try {await route.fulfill({json:{unexpected:'Later GitHub bytes'},headers:{'Access-Control-Allow-Origin':'*'}});}
      finally {finish();}
    });
    try {
      await go(p,forFile(name)+'&view=source');
      await oldRequest;
      listReady();
      await p.waitForFunction(()=>state.bundled.size>0);
      await level(p,'engineering');
      respond();await completed;
      await p.locator('#file-content[aria-busy="false"] pre').waitFor();
      assert.ok((await textOf(p,'#file-version')).includes(catalogued.sha.slice(0,12)));
      assert.match(await textOf(p,'#github-file'),/Compare GitHub/);
      assert.doesNotMatch(await textOf(p,'#file-content'),/Later GitHub bytes/);
      assert.equal(await p.locator('#file-content pre').textContent(),read(name).toString());
      const [saved]=await Promise.all([p.waitForEvent('download'),p.locator('#download').click()]);
      assert.ok(fs.readFileSync(await saved.path()).equals(read(name)));
      await saved.delete();
    } finally {listReady();respond();}
  });
  test(engine+' an unknown bookmark clears the old file while the tree loads',{timeout:30000},async t=>{
    const name='awaiting-listing/new-note.md', prior='robot_control/LEARN.md';
    const {p,net}=await visit(t,engine,'delay',1024,[
      {path:name,type:'blob',mode:'100644',size:34,sha:'7'.repeat(40)}
    ]);
    net.raw.set(name,'# Newly listed file\n');
    let oldReady,start;
    const hold=new Promise(done=>{oldReady=done;}),began=new Promise(done=>{start=done;});
    await p.route(base+prior,async r=>{
      start();await hold;return r.fulfill({body:read(prior),contentType:'text/plain'});
    });
    try {
      await go(p,forFile(prior));await began;
      assert.equal(net.waiting,true);
      const old=p.waitForResponse(base+prior);
      await go(p,forFile(name));oldReady();await (await old).finished();
      await p.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok()))));
      assert.equal(await textOf(p,'#file-name'),'new-note.md');
      assert.equal(await p.locator('#download').getAttribute('href'),null);
      assert.equal(await p.locator('#github-file').getAttribute('href'),null);
      assert.equal(await p.locator('#copy').isDisabled(),true);
      assert.equal(await p.locator('#file-content h1').count(),0);
      await level(p,'engineering');
      net.mode='fresh';net.release();
      await p.locator('#file-content h1').waitFor();
      assert.equal(await textOf(p,'#file-content h1'),'Newly listed file');
      assert.equal(await p.locator('#download').getAttribute('href'),raw+name);
    } finally {oldReady();}
  });
}

for(const engine of ['chromium','webkit']) {
  test(engine+' old preview bookmark and keyboard skip keep the right reader',async t=>{
    const {p}=await visit(t,engine);
    await go(p,'#viewer','#file-content h1');
    assert.equal(await textOf(p,'#file-name'),'PROJECT-STATUS.md');
    assert.equal(await p.evaluate(()=>document.activeElement.id),'viewer');
    assert.match((await copy(p)).hash,/file=robot_control%2FPROJECT-STATUS\.md/);
    await go(p,'#viewer&section=argus-progress','#section-argus-progress:focus');
    await level(p,'engineering');
    await stable(p,'#section-argus-progress');
    assert.match((await copy(p)).hash,/file=robot_control%2FPROJECT-STATUS\.md&section=argus-progress/);
    await go(p,'#topic=straight-stop&edition=engineering','#experiment input[type=range]');
    await button(p,'First zero').click();
    const before=await stateOf(p),url=p.url();
    await p.locator('a.skip').focus();
    await p.keyboard.press('Enter');
    assert.equal(await p.evaluate(()=>document.activeElement.id),'main');
    assert.equal(p.url(),url);
    assert.deepEqual(await stateOf(p),before);
    await go(p,'#top','.first-trace');
    assert.equal(await textOf(p,'.intro h1'),'Why did Stop fail?');
  });
}

for (const engine of ['chromium','webkit']) {
  test(engine+' archive drawings stay reachable without embedding active files',async t=>{
    const {p,calls}=await visit(t,engine,'snapshot',820);
    const overview=forFile('archive/README.md');
    const expected=files.filter(f=>f.path.startsWith('archive/')&&/\.(svg|bmp)$/i.test(f.path)&&
      read('archive/README.md').toString().includes('/'+f.path+')')).map(f=>f.path).sort();
    assert.ok(expected.length>=4);
    await go(p,overview,'#file-content h1');
    const links=p.locator('#file-content a.asset-source');
    assert.deepEqual(await links.evaluateAll(list=>list.map(n=>new URLSearchParams(n.hash.slice(1)).get('file')).sort()),expected);
    assert.equal(await p.locator('#file-content img[src$=".svg"],#file-content img[src$=".bmp"]').count(),0);
    assert.equal(calls.some(url=>expected.some(name=>url.endsWith(escapePath(name)))),false);
    const pictures=p.locator('#file-content .archive-image img');
    assert.ok(await pictures.count()>0);
    assert.equal(await pictures.evaluateAll(list=>list.every(n=>{
      const ref=n.parentElement.hash;
      const file=new URLSearchParams(ref.slice(1)).get('file');
      return n.getBoundingClientRect().height>=180&&file&&decodeURIComponent(new URL(n.src).pathname).endsWith('/'+file);
    })),true,'Lazy images need room and a link to the original before they load');
    const labels=await links.allTextContents();
    await level(p,'engineering');
    assert.notDeepEqual(await links.allTextContents(),labels);
    for (const name of expected) {
      const target=forFile(name);
      const a=p.locator('#file-content a.asset-source[href="'+target+'"]');
      await a.click();
      await p.waitForFunction(file=>state.selected===file&&document.getElementById('file-content').getAttribute('aria-busy')==='false',name);
      assert.equal(await p.locator('#file-content :is(img,iframe,svg,object,embed,script)').count(),0);
      if(name.toLowerCase().endsWith('.svg')) {
        assert.equal(await p.locator('#file-content pre code').textContent(),read(name).toString());
        assert.equal(await p.locator('#download').getAttribute('download'),path.basename(name)+'.txt');
      } else {
        assert.match(await textOf(p,'#file-meta'),/^BMP .*\bKB/);
        assert.equal(await p.locator('#download').getAttribute('href'),base+escapePath(name));
      }
      await p.goBack();
      await links.first().waitFor();
    }
    const historical=files.find(f=>f.path.startsWith('knowledge/')&&f.path.endsWith('.md'));
    assert.ok(historical);
    await go(p,forFile(historical.path),'#file-context .old-references');
    assert.equal(await p.locator('#file-context [href^="#topic=archive-guide"]').count(),1);
    await level(p,'student');
    assert.match(await textOf(p,'#file-context .old-references'),/filename/);
  });
}

for (const engine of ['chromium','webkit']) {
  for(const arrival of ['fresh','delay'])test(engine+' archive image follows the '+arrival+' file listing',async t=>{
    const source=read('archive/README.md').toString();
    const asset=files.find(r=>r.path.startsWith('archive/')&&r.path.endsWith('.png')&&
      source.includes('/'+r.path+')')&&!registry.evidence.some(b=>b.path===r.path));
    assert.ok(asset);
    const {p,net}=await visit(t,engine,arrival,820,[{...asset,sha:'b'.repeat(40)}]);
    const url=raw+escapePath(asset.path);
    const supplied=await p.evaluate(()=>{
      const c=document.createElement('canvas');c.width=7;c.height=3;
      const ctx=c.getContext('2d');ctx.fillStyle='#0b7b57';ctx.fillRect(0,0,c.width,c.height);
      return c.toDataURL().split(',')[1];
    });
    await p.context().route(url,r=>r.fulfill({body:Buffer.from(supplied,'base64'),contentType:'image/png'}));
    await go(p,forFile('archive/README.md'),'#file-content .archive-image');
    const link=p.locator('#file-content a.archive-image[href="'+forFile(asset.path)+'"]').first();
    let before;
    if(arrival==='delay') {
      const snapshot=base+escapePath(asset.path);
      await link.evaluate(a=>a.scrollIntoView({block:'center'}));
      await p.waitForFunction(target=>Array.from(document.images).some(el=>el.src===target&&el.complete&&el.naturalWidth),snapshot);
      await level(p,'engineering');
      await link.focus();
      before=await link.boundingBox();
      assert.equal(net.waiting,true);net.mode='fresh';net.release();
    }
    await p.waitForFunction(()=>!document.getElementById('refresh').disabled);
    assert.match(await textOf(p,'#sync-label'),/^GitHub/);
    if(before) {
      assert.ok(Math.abs((await link.boundingBox()).y-before.y)<5);
      assert.ok(await link.evaluate(a=>a===document.activeElement),'Keep keyboard focus when the image source changes');
    }
    const verify=async img=>{
      assert.equal(await img.getAttribute('src'),url);
      await img.scrollIntoViewIfNeeded();
      await p.waitForFunction(target=>Array.from(document.images).some(el=>el.src===target&&el.complete&&el.naturalWidth>0),url);
      await img.evaluate(el=>el.decode());
      assert.deepEqual(await img.evaluate(el=>[el.naturalWidth,el.naturalHeight]),[7,3]);
    };
    await verify(link.locator('img'));await level(p,before?'student':'engineering');
    await verify(link.locator('img'));await link.click();
    await p.waitForFunction(name=>state.selected===name&&state.ready,asset.path);
    await verify(p.locator('#file-content img'));
    assert.equal(await p.locator('#download').getAttribute('href'),url);
  });
}

for (const engine of ['chromium','webkit']) {
  test(engine+' late file listing preserves horizontal reading position',async t=>{
    const name='Extra folder/columns.md';
    const table=cell=>'|'+(cell+'|').repeat(28)+'\n';
    const example='# Checkpoints\n\n'+table('Step')+table('---')+table('70')+'\n~~~\n'+'sample '.repeat(25)+'\n~~~\n';
    const extra={path:name,type:'blob',mode:'100644',size:example.length,sha:'8'.repeat(40)};
    const {p,net}=await visit(t,engine,'delay',390,[extra]);
    await p.route(base+'catalog.json',r=>r.fulfill({json:{...catalog,files:[...catalog.files,extra]}}));
    await p.route(base+escapePath(name),r=>r.fulfill({body:example,contentType:'text/plain'}));
    const regions='#file-content .table-scroll,#file-content pre';
    await go(p,forFile(name),regions);
    const positions=()=>p.locator(regions).evaluateAll(nodes=>nodes.map(n=>({
      x:n.scrollLeft,y:n.getBoundingClientRect().top,focus:n===document.activeElement
    })));
    await p.locator(regions).evaluateAll(nodes=>{
      nodes[0].scrollIntoView({block:'center'});nodes[0].focus({preventScroll:true});
      nodes.forEach((n,i)=>{n.scrollLeft=110+i*10;});
    });
    const before=await positions();
    assert.ok(before.length===2&&before[0].focus&&before.every(r=>r.x>=100),'Two wide regions in the fixture');
    assert.equal(net.waiting,true);net.mode='fresh';net.release();
    await p.waitForFunction(()=>document.getElementById('sync-label').textContent.startsWith('GitHub'));
    const after=await positions();
    assert.ok(after[0].focus);
    for(const i of [0,1]) {
      assert.ok(Math.abs(after[i].x-before[i].x)<2&&Math.abs(after[i].y-before[i].y)<5,'Keep the selected row and column');
    }
  });
}
