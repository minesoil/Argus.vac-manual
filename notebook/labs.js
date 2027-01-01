'use strict';
// Native controls use data records only. No viewer loads HTML, embeds a controller or executes a file.
function svgNode(tag,attributes={},text) {
  const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [k,v] of Object.entries(attributes)) n.setAttribute(k,v);
  if(text!=null)n.textContent=text;
  return n;
}
function chart(width,height,alt) {
  return svgNode('svg',{viewBox:'0 0 '+width+' '+height,role:'img','aria-label':alt,class:'plot'});
}
function zeroPlot(a,b) {
  const wrap=node('div','zero-plot');
  for(const [idx,n] of [a,b].entries()) {
    const row=node('div','measure',node('span','',idx?'Candidate':'Original'),node('b','',n==null?'Unknown':signed(n)+' ms'));
    const bar=chart(600,18,(idx?'Candidate ':'Original ')+(n??'unknown')+' ms');
    bar.append(svgNode('rect',{width:600,height:6,y:6,rx:3,class:'track'}));
    if(n!=null) {
      const end=6+588*Math.max(0,n)/Math.max(600,a||0,b||0);
      bar.append(svgNode('rect',{width:end,height:6,y:6,rx:3,class:idx?'teal-fill':'gold-fill'}),
        svgNode(idx?'rect':'circle',idx?{x:end-6,y:3,width:12,height:12,class:'teal-fill'}:{cx:end,cy:9,r:7,class:'gold-fill'}));
    }
    wrap.append(row,bar);
  }
  wrap.append(node('div','axis',node('span','','Stop · 0 ms'),node('span','',Math.max(a||0,b||0,600)+' ms')));
  return wrap;
}
const signed=x=>x>0?'+'+x:String(x);
const digits=(x,n=2)=>Number.isFinite(x)?x.toFixed(n):'—';
const prettify=x=>x==null||x===''?'—':String(x).replaceAll('_',' ').replaceAll('-',' ');
const factGrid=(items)=>node('dl','facts',...items.map(([k,v])=>node('div','',node('dt','',k),node('dd','',v??'—'))));
function plate(title,...content) {return node('div','plate',node('h3','',title),...content);}
function notice(msg){return node('p','lab-note',msg);}
function lines(data,keys,unit,idx,options={}) {
  const w=500,h=191,pad=57,end=w-15,baseline=h-31;
  const values=data.flatMap(d=>keys.map(k=>d[k])).filter(Number.isFinite);
  const low=Math.min(0,...values), high=Math.max(.01,options.max||0,...values);
  const x=i=>pad+(end-pad)*i/Math.max(data.length-1,1);
  const y=n=>baseline-(n-low)/(high-low)*(baseline-14);
  const plot=chart(w,h,options.label||unit+' over time');
  for (const n of [low,(high+low)/2,high]) {
    plot.append(svgNode('line',{x1:pad,x2:end,y1:y(n),y2:y(n),class:'gridline'}),
      svgNode('text',{x:pad-7,y:y(n)+5,'text-anchor':'end'},String(+n.toFixed(1))));
  }
  const stamp=r=>r?.ms==null?'':r.ms+' ms';
  for (const [i,label] of [[0,stamp(data[0])],[data.length-1,stamp(data.at(-1))]]) plot.append(svgNode('text',{x:x(i),y:h-6,'text-anchor':i?'end':'start'},label));
  keys.forEach((key,j)=>{
    const pts=data.map((row,i)=>[x(i),y(row[key])].join(',')).join(' ');
    plot.append(svgNode('polyline',{points:pts,fill:'none',class:j?'trace-b':'trace-a'}));
  });
  if(Number.isFinite(options.limit))plot.append(svgNode('line',{x1:pad,x2:end,y1:y(options.limit),y2:y(options.limit),class:'limit'}));
  if(data[idx]) {
    plot.append(svgNode('line',{x1:x(idx),x2:x(idx),y1:5,y2:baseline,class:'marker'}));
    keys.forEach((key,j)=>plot.append(svgNode(j?'rect':'circle',j?
      {x:x(idx)-4,y:y(data[idx][key])-4,width:8,height:8,class:'gold-fill'}:
      {cx:x(idx),cy:y(data[idx][key]),r:5,class:'teal-fill'})));
  }
  return plot;
}
function roomMap(room,points,index,alt,body={front:.22,rear:.18,half_width:.19}) {
  const scale=92, margin=15, h=room.height*scale+2*margin, w=room.width*scale+2*margin;
  const map=chart(w,h,alt);
  const g=svgNode('g',{transform:'translate('+margin+','+(h-margin)+') scale('+scale+',-'+scale+')'});
  map.append(g);
  g.append(svgNode('rect',{width:room.width,height:room.height,fill:'#142f35',stroke:'#a2c9c6','stroke-width':.023}));
  for(let x=.5;x<room.width;x+=.5)g.append(svgNode('path',{d:'M'+x+' 0V'+room.height,stroke:'#28494d','stroke-width':.009}));
  for(let y=.5;y<room.height;y+=.5)g.append(svgNode('path',{d:'M0 '+y+'H'+room.width,stroke:'#28494d','stroke-width':.009}));
  for(const [x,y,r,t] of room.boxes)g.append(svgNode('rect',{x,y,width:r-x,height:t-y,fill:'#526d70',stroke:'#a2c0bd','stroke-width':.013}));
  for(const [cx,cy,r] of room.posts)g.append(svgNode('circle',{cx,cy,r,fill:'#abc8c3'}));
  for(const [i,track] of points.entries()) {
    const path=track.slice(0,index+1),[x,y,angle]=path.at(-1);
    const color=i?'#ffbf6c':'#5ee1cc';
    const line=svgNode('polyline',{points:path.map(p=>p[0]+','+p[1]).join(' '),fill:'none',stroke:color,'stroke-width':.032});
    if(i)line.setAttribute('stroke-dasharray','.05 .035');g.append(line);
    const shape=svgNode('g',{transform:'translate('+x+' '+y+') rotate('+(angle*180/Math.PI)+')'});
    shape.append(svgNode('rect',{x:-body.rear,y:-body.half_width,width:body.front+body.rear,height:2*body.half_width,fill:color,'fill-opacity':.16,stroke:color,'stroke-width':.023}),
      svgNode('path',{d:'M-.09 -.11L.18 0L-.09 .11L-.035 0Z',fill:color}));
    g.append(shape);
  }
  return map;
}
function makeLab(root,topic,data) {
  root.dataset.lab=topic.id;root.tabIndex=-1;
  const controls=node('div','lab-controls'),shortcuts=node('div','lab-shortcuts'),display=node('div','lab-stage');
  const toolbar=node('div','transport'),status=node('output','play-status');
  const v={}, defaults={},selects=[],quick=[];
  let max=0,timer=null,configure=()=>{},draw=()=>{},startAt=0,stepLabel='Step',hasTrack=false;
  const picker=(key,label,items,defaultValue,onchange)=>{
    const field=choose(label,items,defaultValue,x=>{
      v[key]=x;halt();
      if(onchange)onchange(x);else if(hasTrack)v.step=startAt;
      render(true);
    });
    const select=field.querySelector('select');
    controls.append(field);defaults[key]=select.value;v[key]=select.value;
    const choice=node('span','current-value');
    choice.setAttribute('aria-hidden','true');
    field.append(choice);
    selects.push({key,select,choice});
  };
  function shortcut(label,change,active,disabled) {
    const b=action(label,()=>{halt();change();render(true);});
    quick.push({b,active,disabled});shortcuts.append(b);return b;
  }
  const scrub=el('input');scrub.type='range';scrub.min=0;scrub.step=1;
  // Draw every input. Write the final position after a drag or rapid keyboard sequence.
  let pendingSeek=null;
  function cancelSeek(){clearTimeout(pendingSeek);pendingSeek=null;}
  function saveSeek(){
    if(!pendingSeek)return;
    cancelSeek();
    if(root.isConnected && currentRoute()[1]===topic.id)setParams(serialize());
  }
  const next=action('Next',()=>stepBy(1)),prev=action('Previous',()=>stepBy(-1));
  const play=action('Play',()=>{if(timer){halt();return;} if(v.step>=max)v.step=0;render(true);
    timer=setInterval(()=>{if(v.step>=max){halt();return;}v.step++;render(true);},650);
    play.textContent='Pause';});
  const reset=action('Reset',()=>{halt();Object.assign(v,defaults);render(true);});
  function halt(){clearInterval(timer);timer=null;play.textContent='Play';}
  function stepBy(delta){halt();v.step+=delta;render(true);}
  function track(label,initial=0){
    hasTrack=true;startAt=initial;stepLabel=label;v.step=defaults.step=initial;
    scrub.setAttribute('aria-label',label);
    scrub.oninput=()=>{
      halt();v.step=Number(scrub.value);render();
      cancelSeek();pendingSeek=setTimeout(saveSeek,170);
    };
    scrub.onpointerup=scrub.onkeyup=scrub.onblur=saveSeek;
    toolbar.append(node('div','scrub-label',status,scrub),node('div','transport-buttons',prev,play,next,reset));
  }
  function bounds(length,label) {
    max=Math.max(0,length-1); v.step=Math.max(0,Math.min(max,Math.trunc(v.step)||0));
    scrub.max=String(max);scrub.value=String(v.step);
    prev.disabled=v.step===0;next.disabled=v.step===max;
    status.textContent=typeof label==='function'?label(v.step):stepLabel+' '+(v.step+1)+' / '+length;
    scrub.setAttribute('aria-valuetext',status.textContent);
  }
  function serialize(){return Object.fromEntries(Object.keys(defaults).map(k=>[k,v[k]]));}
  function render(save=false) {
    configure();
    for (const {key,select,choice} of selects) {
      select.value=v[key];
      const name=select.selectedOptions[0]?.textContent||'';
      if (choice.dataset.value!==name) {
        choice.dataset.value=name;
        choice.textContent=name.length>19?name:'';
      }
    }
    for (const {b,active,disabled} of quick) {
      if(active)b.setAttribute('aria-pressed',String(!!active()));
      if(disabled)b.disabled=!!disabled();
    }
    const expanded=new Set([...display.querySelectorAll('details[open]')].map(d=>d.dataset.slot));
    const offsets=[...display.querySelectorAll('.table-scroll')].map(d=>[d.scrollLeft,d.scrollTop]);
    display.replaceChildren();draw();
    display.querySelectorAll('details').forEach((d,i)=>{d.dataset.slot=String(i);if(expanded.has(String(i)))d.open=true;});
    display.querySelectorAll('.table-scroll').forEach((n,i)=>{if(offsets[i])n.scrollTo(...offsets[i]);});
    if (save) {cancelSeek();setParams(serialize());}
  }
  function restore() {
    halt();cancelSeek();Object.assign(v,defaults);
    for (const {key,select} of selects) {
      const x=params().get(key);
      if([...select.options].some(o=>o.value===x)) v[key]=x;
    }
    if(hasTrack && /^\d{1,5}$/.test(params().get('step'))) v.step=Number(params().get('step'));
    render();
  }
  root.append(controls,shortcuts,toolbar,display);
  const id=topic.view;
  if (id==='straight-stop') {
    const before='renewal_before_commit_both_stops_lost',after='renewal_after_commit_both_stops_lost';
    const variants=['unchanged','candidate'];
    const cases=Object.keys(data);
    picker('case','Schedule',cases.map(k=>[k,prettify(k)]),before,()=>{v.step=0;});
    picker('variant','Inspect events from',[['unchanged','Original'],['candidate','Candidate']],'unchanged',()=>{v.step=0;});
    const events=()=>data[v.case][v.variant].events;
    const noticeAt=()=>Math.max(0,events().findIndex(e=>e.event==='stop_invoked'));
    for (const [label,key] of [['Before commitment',before],['After commitment',after],['Ordinary Stop','arrival_before_stop'],['Lost request','stop_lost'],['Lost reply','stop_reply_lost'],['Old scan, new label','relabeled_exact']])
      shortcut(label,()=>{v.case=key;v.step=noticeAt();},()=>v.case===key);
    track('Event',noticeAt());
    shortcut('Jump to Stop',()=>{v.step=noticeAt();},null,()=>!events().some(e=>e.event==='stop_invoked'));
    shortcut('First zero',()=>{v.step=Number(data[v.case][v.variant].first_zero_order)-1;},null,()=>!data[v.case][v.variant].first_zero_order);
    configure=()=>bounds(events().length,i=>'Event '+(i+1)+' / '+events().length+' · '+events()[i].ms+' ms');
    draw=()=>{
      const r=data[v.case],active=r[v.variant],e=events()[v.step];
      const zero=k=>r[k].first_zero_from_stop_ms==null?null:Number(r[k].first_zero_from_stop_ms);
      const summary=plate(say('When the targets reached zero','First zero targets relative to Stop'),
        zeroPlot(zero('unchanged'),zero('candidate')),
        node('p','',active.stop_ms==null?say('No Stop notice on this schedule. Read the event times below.','No invocation offset in this schedule. Inspect absolute event times.'):
        say('Stop was called at ','Stop invocation at ')+active.stop_ms+' ms · '+prettify(r.gate)));
      const last=events().slice(0,v.step+1).reverse().find(p=>p.actor==='receiver'&&p.wheels);
      const when=active.stop_ms==null?'':signed(e.ms-Number(active.stop_ms))+' ms';
      const record=node('div','event-focus',node('span','eyebrow',(v.variant==='candidate'?'Candidate':'Original')+' · '+e.actor),
        node('h3','',prettify(e.event)),factGrid([['Event',e.order],['Clock',e.ms+' ms'],['From Stop',when||'—'],
        ['Message',prettify(e.frame?.kind)],['Last board targets',last?last.wheels.join(' / '):'—'],['Expiry',last?.expiry_ms!=null?last.expiry_ms+' ms':'—']]),
        node('p','',say('The event number breaks ties on this clock. Each version has its own order.',
          'Use the ordinal for within-variant ordering. Event indices do not align across variants.')));
      display.append(node('div','split',summary,record));
      display.append(tabulate(['Run','Expectation','Stops lost','Accepted','Replies used','First zero'],variants.map(k=>[
        k==='unchanged'?'Original':'Candidate',r[k].verdict,r[k].stops_lost,r[k].stops_accepted,r[k].stop_replies_consumed,
        zero(k)==null?'—':signed(zero(k))+' ms']),'Schedule results'));
      display.append(notice(say('Check for this schedule · ','Expected observation · ')+r.expected),
        node('details','',node('summary','','Recorded outcome and exact event fields'),node('p','',active.observed),
          node('pre','',JSON.stringify(e,null,2))));
      const range=events().slice(Math.max(0,v.step-2),v.step+3);
      const table=tabulate(['Event','Time','From Stop','Source','Action','Message'],range.map(it=>[
        it.order,it.ms+' ms',active.stop_ms==null?'—':signed(it.ms-Number(active.stop_ms))+' ms',
        it.actor,prettify(it.event),prettify(it.frame?.kind)]),'Events around the selected step');
      table.querySelectorAll('tbody tr').forEach((tr,i)=>{if(range[i].order===e.order)tr.className='selected-event';});
      display.append(table);
    };
  } else if (id==='stop-distance') {
    const lanes={delay:['timer','lag'],hazard:['obstacle','blocked']};
    const titles={timer:'No extra delay',lag:'Unexpected 200 ms delay',obstacle:'Obstacle at 0.60 s',blocked:'Delay known in advance'};
    const phases={assessing:'Checking the path',forward:'Forward request',braking:'Braking',settled:'Model settled',fault:'Fault'};
    const start=key=>data[key].findIndex(r=>r.stop_path!=null);
    const fault=key=>data[key].findIndex(r=>r.phase==='fault');
    const keys=()=>lanes[v.pair];
    const dist=r=>r.stop_path==null?null:(r.x-r.stop_path)*1000;
    picker('pair','Movie comparison',[['delay','Timer and delay'],['hazard','Obstacle and refusal']],'delay',
      ()=>{v.step=start(keys()[0]);});
    track('Sample',start('timer'));
    shortcut('Stop request',()=>{v.step=start(keys()[0]);});
    shortcut('First fault',()=>{v.step=fault(keys()[1]);});
    shortcut('A · First zero speed',()=>{v.step=data[keys()[0]].findIndex((r,i)=>i>=start(keys()[0])&&r.v===0);});
    shortcut('Final sample',()=>{v.step=data[keys()[0]].length-1;});
    configure=()=>bounds(data[keys()[0]].length,i=>digits(data[keys()[0]][i].t)+' s · sample '+(i+1)+' / '+data[keys()[0]].length);
    draw=()=>{
      const pair=node('div','split');
      const names={time_limit:'Time limit',excess_stop_distance:'Distance over budget',
        body_or_margin_conflict:'Obstacle in path',braking_budget:'Start refused'};
      for (const [index,key] of keys().entries()) {
        const rows=data[key],selected=rows[v.step],residual=dist(selected);
        const y=mm=>152-2*mm,x=i=>54+i*4.25;
        const plot=chart(500,195,titles[key]+'. '+say('Travel from the sample before Stop','Cumulative path from the pre-Stop sample')+' · mm');
        for (const mm of [0,20,40,60]){
          plot.append(svgNode('line',{x1:54,y1:y(mm),x2:475,y2:y(mm),stroke:mm===40?'#ae501f':'#b4c9c2',
            'stroke-dasharray':mm===40?'5 4':'none','stroke-width':mm===40?2:1}),
            svgNode('text',{x:44,y:y(mm)+5,'text-anchor':'end'},mm));
        }
        for(const i of [0,49,99])plot.append(svgNode('text',{x:x(i),y:182,'text-anchor':'middle'},digits(rows[i].t)+' s'));
        const begin=start(key);
        if(begin>=0)plot.append(svgNode('polyline',{points:rows.map((r,i)=>r.stop_path==null?'':x(i)+','+y(dist(r))).filter(Boolean).join(' '),
          class:'trace-a',fill:'none'}));
        plot.append(svgNode('line',{x1:x(v.step),x2:x(v.step),y1:20,y2:152,stroke:'#516663','stroke-width':1.5}));
        if(residual!=null)plot.append(svgNode('circle',{cx:x(v.step),cy:y(residual),r:6,class:residual>40?'gold-fill':'teal-fill'}));
        const card=plate((index?'B':'A')+' · '+titles[key],
          node('p','',node('strong','',selected.reason==='braking_budget'?'Start refused':phases[selected.phase]),
            selected.reason&&selected.reason!=='braking_budget'?' · '+names[selected.reason]:''),
          node('strong','big-figure',residual==null?'—':digits(residual)+' mm'),plot,
          factGrid([['Speed',digits(selected.v*1000,1)+' mm/s'],['Pending requests',selected.pending],
            ['Path from start',digits(selected.x*1000)+' mm'],['Stop reference',selected.stop_path==null?'—':digits(selected.stop_path*1000)+' mm']]));
        if(begin<0)card.append(notice(say('No motion was requested. There is no Stop reference.','Preflight refusal held zero throughout. Residual travel is undefined.')));
        pair.append(card);
      }
      display.append(pair,notice(say('The line shows distance in millimeters after the reference. The dotted line marks 40 mm. The vertical marker follows the selected time.',
        'Residual path in millimeters versus simulated seconds. The dashed limit is 40 mm. A vertical cursor marks the selected sample.')));
      const details=node('details','',node('summary','','Read both sample sequences'));
      const cells=r=>[r.command,r.pending,digits(r.v*1000,1),dist(r)==null?'—':digits(dist(r)),r.phase];
      details.append(tabulate(['Time · s',...['A','B'].flatMap(k=>['Request','Pending','mm/s','After Stop · mm','Phase'].map(l=>k+' · '+l))],
        data[keys()[0]].map((r,i)=>[digits(r.t),...cells(r),...cells(data[keys()[1]][i])]),'Recorded Stop movie samples'));
      display.append(details,link('Watch the original simulation movie',fileHash(topic.links.find(l=>l.target.endsWith('Argus-Stop-'+(v.pair==='delay'?1:2)+'.mp4')).target.slice(5)),'text-action'));
    };
  } else if (id==='manual-stop') {
    const pairs=[
      ['Lost message','alone_0_all_missing','alone_0_replies_missing'],
      ['Busy host','no_reply_0_all_missing','no_reply_0_replies_missing'],
      ['Late write','before_check_304_all_missing','during_preparation_304_all_missing'],
      ['One more ms','during_preparation_304_all_missing','during_preparation_305_all_missing']];
    for(const [i,k] of ['a','b'].entries())picker(k,'Run '+k.toUpperCase(),data.map(r=>[r.id,r.label]),pairs[0][i+1]);
    for(const [title,a,b] of pairs)shortcut(title,()=>{v.a=a;v.b=b;},()=>v.a===a&&v.b===b);
    const run=key=>data.find(r=>r.id===v[key]);
    const delta=(r,k)=>(r[k]-r.notice)/1000;
    draw=()=>{
      const a=run('a'),b=run('b'),max=Math.max(350,...[a,b].flatMap(r=>[delta(r,'first'),delta(r,'finish'),delta(r,'lease')]));
      const panels=node('div','split');
      for(const [i,r] of [a,b].entries()) {
        const plot=chart(500,125,'Host wait and receiver samples in milliseconds since Stop');
        const x=us=>16+466*((us-r.notice)/1000)/max;
        plot.append(svgNode('path',{d:'M16 21H'+x(r.finish),class:'trace-a'}),
          svgNode('line',{x1:x(r.lease),x2:x(r.lease),y1:4,y2:87,class:'marker'}));
        for(const w of r.writes.filter(w=>w.event!=='in_flight'))plot.append(svgNode('rect',{x:x(w.us)-4,y:17,width:8,height:8,class:'teal-fill'}));
        for(const [us,active] of r.samples)if(us>=r.notice)plot.append(svgNode(active?'circle':'rect',active?
          {cx:x(us),cy:49,r:3.7,class:'gold-fill'}:{x:x(us)-3,y:68,width:6,height:6,class:'teal-fill'}));
        for (const d of [0,.5,1])plot.append(svgNode('text',{x:16+466*d,y:111,'text-anchor':d===0?'start':d===1?'end':'middle'},digits(max*d,1)+' ms'));
        const card=plate((i?'B':'A')+' · '+r.label,plot);
        card.append(factGrid([['Host returned','+'+delta(r,'finish')+' ms'],['First zero','+'+delta(r,'first')+' ms'],
          ['Target at return',r.active?'Nonzero':'Zero'],['Stop confirmed',r.confirmed?'Yes':'No']]));
        panels.append(card);
      }
      display.append(panels,notice(say('Top line = time spent waiting. Circles mean a nonzero target. Squares below mean zero. The vertical line marks the original time limit.',
        'Top trace spans host wait with write markers. Circles denote active samples, lower squares zero targets. Vertical marker denotes original lease expiry.')));
      for (const [i,r] of [a,b].entries()) display.append(node('details','',node('summary','',(i?'B':'A')+' · Message order'),
        tabulate(['Clock','From notice','Action','Delivery'],r.writes.map(w=>[w.us/1000+' ms',signed((w.us-r.notice)/1000)+' ms',prettify(w.event),prettify(w.delivery)]),'Write attempts'),
        node('p','',say('Stop notice at ','Notice clock ')+r.notice/1000+' ms · '+say('first deadline ','initial expiry ')+r.lease/1000+' ms')));
    };

  } else if (id==='morning-scan-alignment') {
    const trials=()=>data.filter(r=>r.window===Number(v.window));
    picker('window','Observation window',[2,3,5,8],2);
    const examples=[['Two rejections',2,7],['Recovery',2,12],['Timing uncertainty',5,3],['Hidden restart',5,6]];
    for(const [label,w,n] of examples) shortcut(label,()=>{v.window=String(w);v.step=n-1;},()=>+v.window===w&&v.step===n-1);
    track('Scan',6);
    const strip=node('div','scan-strip');toolbar.before(strip);
    const meaning={'Y':'Covered','-':'Missing','?':'Uncertain'};
    for(let i=0;i<12;i++)strip.append(action(String(i+1),()=>{halt();v.step=i;render(true);}));
    configure=()=>{
      const scans=trials();
      bounds(scans.length);
      [...strip.children].forEach((b,i)=>{
        const name=meaning[scans[i].status];
        b.dataset.result=name;b.setAttribute('aria-label','Scan '+(i+1)+', '+name);
        b.setAttribute('aria-pressed',String(i===v.step));b.textContent=(i+1)+' '+({'Y':'✓','-':'×','?':'?'})[scans[i].status];
      });
    };
    draw=()=>{
      const r=trials()[v.step];
      display.append(node('div','split',plate('Window '+r.window+' · Scan '+r.scan,node('strong','big-figure',meaning[r.status]),
        node('p','',prettify(r.classification)),node('p','',say('Across the next boundary','Continuity to the next scan')+' · '+
          ({link:'continuous track',reset:'restart',unknown:'unknown',end:'end of window'})[r.next])),
        factGrid([['Start',r.bounds[0]+' ms'],['End',r.bounds[1]+' ms'],['Possible frames',r.possible_frames],['Definite frames',r.definite_frames],
          ['Cluster rejected',r.definite_cluster?'Yes':'No'],['Recovered here',r.recovered_in_scan?'Yes':'No']])));
      if(r.pairs.length)display.append(tabulate(['Frames','Tracker','Timing'],r.pairs.map(p=>[p.frames.join(' → '),prettify(p.reason),p.definite?'Inside':'Possible only']),'Frame pairs within the scan'));
      else display.append(notice(say('There was no pair to check here.','No adjacent frame pair within the possible interval.')));
      display.append(notice(say('✓ means a tracked pair fits for sure. × means a match is missing. ? means the timing leaves a doubt. Times are relative to this window.',
        '✓ definite coverage · × no qualifying match · ? ambiguous timing. Bounds are window-relative. A reference reset breaks the chain.')));
    };
  } else if (id==='camera-recovery') {
    const methods=['baseline','candidate'],names=['Current selector','4 × 2 grid'];
    const clip=()=>data.cases.find(c=>c.name===v.clip);
    const broken=(r,m)=>r.slot>0&&!['initial','tracked','duplicate_poll'].includes(r[m].reason);
    const failure=()=>clip().rows.findIndex(r=>methods.some(m=>broken(r,m)));
    const recovered=()=>{
      const i=failure();if(i<0)return -1;
      return clip().rows.findIndex(r=>r.slot>i&&methods.some(m=>broken(clip().rows[i],m)&&r[m].reason==='tracked'));
    };
    picker('clip','Generated clip',data.cases.map(c=>[c.name,c.label]),data.default_case,()=>{v.step=Math.max(0,failure());});
    picker('points','Source overlay',[['on','Points and matches'],['off','Image only']],'on',()=>{});
    for(const [label,k] of [['Tight cluster',9],['Strong patch',10],['Scene cut',4]])shortcut(label,()=>{v.clip=data.cases[k].name;v.step=Math.max(0,failure());},()=>v.clip===data.cases[k].name);
    track('Slot',Math.max(0,failure()));
    shortcut('First break',()=>{v.step=failure();},null,()=>failure()<0);
    shortcut('First fit after break',()=>{v.step=recovered();},null,()=>recovered()<0);
    configure=()=>bounds(clip().rows.length,i=>'Slot '+i+' of '+(clip().rows.length-1));
    const vec=arr=>arr?arr.map(x=>digits(x,3)).join(', ')+' px':'Unknown';
    const imageStrip=(k,title,diag)=>{
      if(!k)return notice(say('No usable image here.','No valid strip in this slot.'));
      const svg=chart(640,160,title);
      svg.append(svgNode('image',{href:data.frames[k],width:640,height:160}));
      if(v.points==='on'&&diag) {
        if(diag.hull?.length)svg.append(svgNode('polygon',{points:diag.hull.join(' '),fill:'none',stroke:'#5ee1cc','stroke-width':2}));
        for(const [x,y] of diag.selected||[])svg.append(svgNode('rect',{x:x-3,y:y-3,width:6,height:6,fill:'#ffcf74',stroke:'#172227'}));
        for(const [cx,cy] of diag.inliers||[])svg.append(svgNode('circle',{cx,cy,r:4.5,fill:'#38f6d2',stroke:'#172227'}));
      }
      return svg;
    };
    draw=()=>{
      const c=clip(),r=c.rows[v.step];
      display.append(node('div','split',plate('Input · '+prettify(r.input.kind),imageStrip(r.image,'Generated image at slot '+r.slot)),
        factGrid([['Known adjacent shift',vec(r.known.adjacent_shift_px)],['Position',vec(r.known.position_px)],['Grab',r.input.grab_ns==null?'—':r.input.grab_ns/1e6+' ms'],['Read',r.input.now_ns==null?'—':r.input.now_ns/1e6+' ms']])));
      const comparison=node('div','split');
      for(const [i,m] of methods.entries()) {
        const f=r[m],a=c.counts[m],ref=f.fit_from??f.reference_after??f.reference_before,d=f.diagnostics;
        comparison.append(plate(names[i]+' · '+prettify(f.reason),
          node('p','',ref==null?'No reference':'Source strip · slot '+ref),
          imageStrip(c.rows[ref]?.image,names[i]+' source',d),factGrid([
            ['Reference', (f.reference_before??'—')+' → '+(f.reference_after??'—')],
            ['Step fit',vec(f.measured_px)],['Known over fit',vec(r.known.fit_shift_px[m])],['Matching points',d?.has_mask?d.inliers.length:'—'],
            ['Area spanned',d?.hull_pct==null?'—':digits(d.hull_pct,1)+'%'],['Fits in clip',a.accepted+' / '+a.scheduled]])));
      }
      display.append(comparison,notice(say('Squares show the chosen points. Circles show the ones that agree with the fit. Read x to the right and y down. A new reference starts another chain.',
        'Squares denote selected features, circles mark inliers and the outline bounds their convex hull. Coordinates are image x right, y down. A fresh reference resets the chain.')));
      display.append(tabulate(['Method','Adjacent fits','Across duplicate','Resets','Missing or invalid','Unknown accepted'],methods.map((m,i)=>{
        const a=c.counts[m];return [names[i],a.accepted_adjacent,a.accepted_duplicate_bridge,a.resets,a.invalid_or_missing,a.unknown_accepted];
      }),'Fit counts for this clip'));
    };
  } else if (id==='camera-repeated-patterns') {
    picker('overlay','Patch outline',[['both','Known and predicted'],['known','Known location']],'both');
    picker('shift','Repeating texture shift',[['1','+1 px'],['17','+17 px']],'17');
    const imageAt=(i,w,h,title)=>{
      const s=chart(w,h,title);s.append(svgNode('image',{href:data.images[i],width:w,height:h}));return s;
    };
    draw=()=>{
      const src=imageAt(0,640,160,'Source patch'),dest=imageAt(1,640,160,'Known and predicted patch positions');
      const rect=(x,estimated)=>svgNode('rect',{x,y:25,width:165,height:108,fill:'none',stroke:estimated?'#ffbe4f':'#38f6d2','stroke-width':3,'stroke-dasharray':estimated?'8 5':'none'});
      src.append(rect(158,false));dest.append(rect(175,false));
      const zoom=imageAt(2,80,40,'Magnified left edge of the patch');
      zoom.append(svgNode('path',{d:'M31 0V40',stroke:'#38f6d2','stroke-width':1.3}));
      if(v.overlay==='both') {
        dest.append(rect(158.9919,true));
        zoom.append(svgNode('path',{d:'M14.9919 0V40',stroke:'#ffbe4f','stroke-width':1.3,'stroke-dasharray':'3 2'}));
      }
      display.append(node('div','split',plate('Step 5 · Source',src),plate('Step 6 · Shifted patch',dest)),
        node('div','split',plate('Left edge · enlarged',zoom),node('div','',factGrid([['Known x','+17 px'],['Grid x','+0.992 px'],['Grid y','+0.010 px'],['2D error','16.008 px']]),
        notice(say('Solid line = true edge. The dashed estimate misses it by nearly a whole repeat. Only the grid gave an answer.',
          'Solid = known edge. Dashed = grid x displacement at strip centre, projected as translation. The current selector lost all matches.')))));
      const plots=node('div','split');
      for(const [i,rows] of data.points.entries()) {
        const s=chart(640,160,'Points used by '+(i?'grid':'current')+' selector');
        s.append(svgNode('rect',{width:640,height:160,fill:'#142f35'}),rect(158,false));
        for(const [x,y,fit] of rows)s.append(svgNode(fit?'circle':'rect',fit?{cx:x,cy:y,r:4,fill:'#50f6d5'}:{x:x-3,y:y-3,width:6,height:6,fill:'#ffc151'}));
        plots.append(plate(i?'Grid · 80 inliers':'Current · no matches',s));
      }
      display.append(plots,tabulate(['Selector','Area','Selected','Passed matching','Inliers'],[['Current','Patch',120,0,'—'],['Current','Background',0,0,'—'],['Grid','Patch',36,0,0],['Grid','Background',84,80,80]],'Feature locations'));
      display.append(node('h3','','Repeating texture with no patch'),node('div','split',
        plate('Source · 16 px repeat',imageAt(3,64,40,'Repeating source texture')),plate('Shifted +'+v.shift+' px',imageAt(4,64,40,'Shifted repeating texture'))),
        factGrid([['Known x','+'+v.shift+' px'],['Fit x','+1.000 px'],['Error',digits(Number(v.shift)-1,3)+' px']]),
        notice(say('Switch the shift. You get the same pixels because a whole repeat looks identical.','The two offsets are congruent modulo 16 px. This image cannot uniquely identify the displacement.')));
    };
  } else if (id==='scan-timing') {
    const options=[['-1','−1 μs'],['0','0 μs'],['1','+1 μs']];
    picker('offset','Scan start offset',options,'-1');
    for (const [val,label] of options)shortcut(label,()=>{v.offset=val;},()=>v.offset===val);
    draw=()=>{
      const start=2+Number(v.offset)/1e6,lower=1.9999999999999998,certain=lower>=start;
      const plot=chart(500,155,'First two grab intervals over a 100 ms scan');
      const x=n=>35+4.3*n;
      plot.append(svgNode('rect',{x:x(Number(v.offset)/1000),y:8,width:430,height:28,rx:4,class:'teal-fill'}),
        svgNode('text',{x:250,y:28,'text-anchor':'middle',class:'inverse'},'Opening scan'));
      for(const [i,a] of [0,50].entries()){
        const y=61+i*34;
        plot.append(svgNode('path',{d:'M'+x(a)+' '+y+'h'+(4.3*13)+'m0 -7v14M'+x(a)+' '+(y-7)+'v14',class:'trace-a'}),
          svgNode('circle',{cx:x(a+5),cy:y,r:6,class:'gold-fill'}),svgNode('text',{x:x(a+16),y:y+5},'Grab '+(i+1)));
      }
      for(const n of [0,25,50,75,100])plot.append(svgNode('text',{x:x(n),y:139,'text-anchor':'middle'},n+' ms'));
      display.append(node('div','split',plate('Fixed camera clock',plot),plate(say('Scans we can place for sure','Definite coverage'),
        node('strong','big-figure',(certain?'12':'0')+' / 12'),node('p','',(certain?'0':'12')+' ambiguous · 12 with exact times'),
        node('p','',certain?say('Both grab intervals fit inside the scan.','The opening interval lower bound is inside the sweep.'):
          say('The first grab might come just before the scan starts.','The lower bound precedes the scan start, so the pair is ambiguous.')))),
        factGrid([['Start',start.toFixed(9)+' s'],['End',(start+.1).toFixed(9)+' s'],['First lower bound',String(lower)+' s']]),
        notice(say('The dots are the exact grabs. Bars show when the camera might have grabbed the images. A microsecond is too small to see at this scale.',
          'Dots show generated instants. Bars span the 13 ms uncertainty intervals. Use the printed bounds to resolve a microsecond at this scale.')));
    };

  } else if (id==='sensor-agreement') {
    const keys=Object.keys(data).filter(k=>k.endsWith('/lounge')).map(k=>k.split('/')[0]);
    picker('scenario','Situation',keys.map(k=>[k,data[k+'/lounge'].label]),'both_quiet');
    picker('room','Virtual room',['lounge','dining','doorway'],'lounge');
    for(const [label,key] of [['Fresh labels','fresh_labels_small_jitter'],['Broken chain','reject_then_reference'],
      ['Unpaired times','unpaired_times'],['Reverse range','range_reversed'],['Repeating texture','repeated_texture'],['Out and back','return_to_start']])
      shortcut(label,()=>{v.scenario=key;},()=>v.scenario===key);
    const block=(title,part)=>plate(title,factGrid(part.values),...part.notes.map(t=>node('p','',t)));
    draw=()=>{
      const r=data[v.scenario+'/'+v.room];
      display.append(node('div','split',block(r.label,r.setup),block(say('Range sensor','Independent scan registration'),r.distance)),
        node('div','split',...r.methods.map((m,i)=>block(i?'4 × 2 grid':'Current selector',m))),
        tabulate(r.attempts[0],r.attempts.slice(1),'Camera attempts'),
        notice(say('The camera counts pixels. The range sensor estimates millimetres and degrees. You can compare when they changed. There is no conversion between them here.',
          'Endpoint timing uses a shared simulated clock. Without calibration, pixel displacement cannot establish metric or directional agreement with scan registration.')));
    };
  } else if (id==='virtual-route') {
    const trial=()=>data.trials[[v.room,v.stress,v.profile].join('/')];
    const jump=k=>{v.event=k;v.step=trial().events[k]/data.pose_ms;};
    const first=()=>jump(trial().events.missing==null?'stop':'missing');
    picker('room','Room',[['dead-end','Dead end'],['lounge','Lounge']],data.default[0],first);
    picker('stress','Conditions',[['nominal','Nominal'],['combined','Slip and lag']],data.default[1],first);
    picker('profile','Run',[['missing-four','Four missing scans'],['missing-five','Five missing scans'],['operator-stop','Operator Stop'],
      ['turn-dropout-and-stop','Dropout and Stop']],data.default[2],first);
    picker('event','Measure from',[['missing','First missed scan'],['stop','Stop']],'missing',k=>jump(k));
    for (const [name,key] of [['Jump to missed scan','missing'],['Jump to Stop','stop']])
      shortcut(name,()=>jump(key),()=>v.event===key,()=>trial().events[key]==null);
    track('Pose',trial().events.missing/data.pose_ms);
    configure=()=>{
      const run=trial();
      for(const o of selects.find(s=>s.key==='event').select.options)o.disabled=run.events[o.value]==null;
      if(run.events[v.event]==null)v.event=run.events.missing==null?'stop':'missing';
      bounds(run.poses.length,i=>run.poses[i][0]+' ms · pose '+(i+1)+' / '+run.poses.length);
    };
    draw=()=>{
      const r=trial(),i=v.step,pose=r.poses[i],tick=r.steps.findLast(t=>t.ms<=pose[0]);
      const evt=r.events[v.event],start=evt/data.pose_ms,trace=r.poses.map(p=>p.slice(1,4));
      const map=roomMap(r.room,[trace],i,'Axle path and body in the virtual '+r.room.name,r.body);
      const p=trace[start];
      map.lastChild.append(svgNode('circle',{cx:p[0],cy:p[1],r:.068,stroke:'#ffc66e','stroke-width':.028,fill:'none'}));
      const queue=tick.queued.map(k=>k||'empty').join(' → ');
      display.append(node('div','split',plate(prettify(v.room)+' · '+prettify(v.stress),map),
        plate(tick.state+' · '+tick.ms+' ms',factGrid([['New request',tick.direction||'none'],['Old queue',queue],['Applied next',tick.advances?tick.applied||'none':'End of trace'],
          ['Fresh scan',tick.fresh?'Yes':'No'],['Decision',prettify(tick.reason)],['Gap at pose',digits(pose[4]*1000)+' mm']]),
          notice(say('The ring marks the chosen event. A blank queue slot can leave the model coasting.','Ring = event pose. A vacant slot applies no request. Residual motion can continue.')))));
      const since=(j,unit)=>i<start?'Before event':digits(r.cumulative[i][j]-r.cumulative[start][j])+unit;
      display.append(factGrid([['Event',prettify(v.event)+' · '+evt+' ms'],['Since event',signed(pose[0]-evt)+' ms'],
        ['Extra path',since(0,' mm')],['Total turn since event',since(1,'°')]]));
      const series=r.cumulative.map(([path,turn],k)=>({path,turn,ms:r.poses[k][0]}));
      display.append(node('div','split',plate('Axle path · mm',lines(series,['path'],'mm',i)),plate('Absolute turn · °',lines(series,['turn'],'°',i))),
        notice(say('Add all the short moves, including turns in opposite directions. The traces start at the beginning of the run.','The charts accumulate Euclidean path length and absolute yaw increments at each 40 ms sample over the entire trace.')));
    };
  } else if (id==='hidden-post') {
    const feeds=[['visible','Visible throughout'],['reveal','Visible at 2,000 ms'],['one_late','Visible at 2,200 ms'],['two_late','Visible at 2,400 ms'],
      ['missing','No new scan'],['old_packet','Old packet'],['new_labels','Old distances, new labels'],['perturbed','Old distances with jitter'],
      ['perturbed_plus_stop','Jitter plus Stop'],['missing_plus_stop','No scan plus Stop']];
    picker('seed','Seed',[17,83],17);
    picker('stress','Conditions',[['combined','Slip and lag'],['nominal','Nominal']],'combined');
    picker('gap','Reference gap',[40,70,120,180].map(n=>[n,n+' mm']),120);
    picker('feed','Inspect feed',feeds,'reveal');
    const get=key=>data.find(r=>r.feed===key && r.seed===+v.seed && r.gap_mm===+v.gap && r.stress===v.stress);
    for(const [k,label] of feeds.slice(1,4))shortcut(label,()=>{v.feed=k;v.step=0;},()=>v.feed===k);
    const result=r=>r.first_post_contact_ms==null?digits(r.min_sampled_gap_mm)+' mm at '+r.closest_sample_ms+' ms':'Contact at '+r.first_post_contact_ms+' ms';
    track('Sample',0);
    configure=()=>bounds(get(v.feed).points.length,i=>get(v.feed).points[i][0]+' ms · '+digits(get(v.feed).points[i][1])+' mm');
    draw=()=>{
      const r=get(v.feed),s=r.points.map(([ms,gap])=>({ms,gap}));
      const trio=feeds.slice(1,4).map(([key,label])=>[label,result(get(key))]);
      const panel=plate('Sampled gap · mm',lines(s,['gap'],'mm',v.step,{max:+v.gap}),node('p','',result(r)));
      display.append(node('div','split',panel,plate('Same approach, later reading',factGrid(trio))),
        factGrid([['Request at 2 s',r.requested_at_2s||'none'],['Applied at 2 s',r.applied_at_2s||'none'],['Fresh at 2 s',r.fresh_at_2s?'Yes':'No'],['Outcome',r.outcome]]),
        notice(say('The trace begins at 2 s. The closest reading uses the full run and can come earlier if the post was visible from the start.',
          'The plot starts at 2,000 ms. The full-run minimum may predate that sample when the initial feed contains the post.')));
      display.append(tabulate(['Simulated input','This run','Contacts · all cases'],feeds.map(([key,label])=>{
        const all=data.filter(d=>d.feed===key);return [label,result(get(key)),all.filter(d=>d.first_post_contact_ms!=null).length+' / '+all.length];
      }),'Hidden post outcomes by feed'));
    };
  } else if (id==='braking-feedback') {
    const options=[['unchanged','Unchanged readings'],['budget_with_actual_parameters','Budget with actual parameters'],['held_path','Held path'],
      ['reported_zero_speed','Reported zero speed'],['both_motion_readings','Held path and zero speed'],['transient_motion_copy','Temporary copied readings']];
    const run=()=>data.examples[v.lag+'/'+v.variant];
    const at=k=>run().rows.findIndex(row=>row.ms===run()[k]);
    const toFirst=()=>{v.step=Math.max(0,at('first'));};
    picker('variant','Feedback',options,data.default_variant,toFirst);
    picker('lag','Model lag',[0,100,200,400].map(n=>[n,n+' ms']),data.default_lag,toFirst);
    track('Sample',at('first'));
    for(const [key,title] of [['first','First settled verdict'],['last_motion','Last model motion']])shortcut(title,()=>{v.step=at(key);},null,()=>at(key)<0);
    configure=()=>bounds(run().rows.length,i=>run().rows[i].ms+' ms · sample '+(i+1)+' / '+run().rows.length);
    draw=()=>{
      const r=run(),active=r.rows[v.step],toMS=x=>x?x+' ms':'None';
      const budget=r.stop_origin==null?null:r.stop_origin+data.budget_mm;
      display.append(node('div','split',plate(prettify(active.phase)+' · '+active.ms+' ms',
        tabulate(['Reading','Reported','Model'],[['Speed',digits(active.reported_mm_s)+' mm/s',digits(active.model_mm_s)+' mm/s'],
          ['Path',digits(active.reported_mm)+' mm',digits(active.model_mm)+' mm']],'Model versus reported readings'),
        node('p','',say('The model travels another ','Residual model path ')+digits(active.remaining_mm)+' mm.')),
        factGrid([['First settled',toMS(r.first)],['Last motion',toMS(r.last_motion)],['Final verdict',prettify(r.final)],['Revoked',r.revoked?'Yes':'No'],
          ['Tail',r.tail==null?'—':digits(r.tail)+' mm'],['Over budget',r.over_budget?'Yes':'No']])));
      const chartFor=(label,key,limit)=>plate(label,lines(r.rows,['model_'+key,'reported_'+key],label,v.step,{max:limit,limit}));
      display.append(node('div','split',chartFor('Speed · mm/s','mm_s'),chartFor('Path · mm','mm',budget)),
        notice(say('Solid line and dot = model. Dashed line and square = reported value. The dotted budget starts 40 mm beyond the model position just before the first zero request.',
          'Solid, circular marker = model. Dashed, square marker = feedback. Dotted threshold = model path one tick before the first zero request plus 40 mm.')),
        factGrid([['Declared lag',r.declared_lag_ms+' ms'],['Declared deceleration',r.declared_decel+' m/s²'],['Reason',prettify(r.reason)]]));
    };
  } else if (id==='missing-scan') {
    const run=()=>data[Number(v.misses)];
    picker('misses','Consecutive misses',data.map((r,i)=>[i,i+' · '+digits(i*.2,1)+' s']),1);
    for(const n of [0,1,4,5,6])shortcut(n===0?'Clean feed':n+' miss'+(n===1?'':'es'),()=>{v.misses=String(n);v.step=10;},()=>Number(v.misses)===n);
    track('Decision',10);
    shortcut('First affected tick',()=>{v.step=10;});
    shortcut('Return or deadline',()=>{v.step=10+Number(v.misses);});
    configure=()=>bounds(run().rows.length,i=>digits(run().rows[i].t,1)+' s · decision '+(i+1)+' / '+run().rows.length);
    draw=()=>{
      const r=run(),row=r.rows[v.step];
      display.append(node('div','split',plate(row.state+' · '+digits(row.t,1)+' s',
        factGrid([['Request',row.direction||'none'],['Scan',prettify(row.reason)],['Old queue',row.queued.map(k=>k||'empty').join(' → ')],
          ['Registration fresh',row.registration_fresh?'Yes':'No'],['Run ended',r.result.outcome],['End clock',digits(r.result.elapsed,1)+' s']])),
        plate(say('What was waiting','Command queue before decision'),node('div','queue',...row.queued.map((x,i)=>node('span','',node('small','',i?'Then':'First'),x||'empty'))),
          notice(say('Read from left to right. Older requests can still get through when the next scan goes missing.','Slots shift once per decision. Direction is the new request, separate from the queued inputs.')))));
      const rows=r.rows.slice(Math.max(v.step-3,0),v.step+5);
      const table=tabulate(['Time','Scan','State','Request','Slot 1','Slot 2'],rows.map(a=>[digits(a.t,1)+' s',prettify(a.reason),a.state,a.direction||'none',...a.queued.map(x=>x||'empty')]),'Decision record');
      table.querySelectorAll('tbody tr').forEach((tr,i)=>{if(rows[i]===row)tr.className='selected-event';});
      display.append(table);
    };
  } else if (id==='policy-replay') {
    const names=[['baseline','Baseline'],['recovery','Recovery'],['coverage','Coverage'],['loops','Loop escape'],['v3','V3 alpha'],['v31','V3.1'],['v34','V3.4'],['v35','V3.5'],['v36','V3.6'],['v37','V3.7']];
    picker('room','Room',Object.keys(data.rooms),'lounge');
    picker('seed','Seed',[17,83],17);
    picker('a','Route A',names,'baseline');
    picker('b','Route B',names,'v37');
    const run=key=>data.trials[[v.room,v.seed,v[key]].join('/')];
    track('Decision',10);
    configure=()=>bounds(Math.max(run('a').rows.length,run('b').rows.length),i=>digits(i*.2,1)+' s · decision '+(i+1));
    draw=()=>{
      const paired=node('div','split');
      for (const key of ['a','b']){
        const {rows,result}=run(key),i=Math.min(v.step,rows.length-1),r=rows[i];
        paired.append(plate(key.toUpperCase()+' · '+new Map(names).get(v[key]),
          roomMap(data.rooms[v.room],[rows.map(row=>row.pose)],i,'Route '+key+' in '+v.room),
          factGrid([['Time',digits(r.t,1)+' s'],['State',r.state],['Request',r.direction||'none'],
            ['Position · m',r.pose.slice(0,2).map(x=>digits(x)).join(', ')],['Heading',digits(r.pose[2]*180/Math.PI,1)+'°'],['Run ended',result.outcome]])));
      }
      display.append(paired,notice(say('The arrow shows which way the model faces. The line connects the saved axle positions. A finished run stays on its last point.',
        'Arrow = heading. Path joins axle samples at decision times. A terminated trial holds its final recorded pose.')));
    };

  } else if (id==='brush-width') {
    const values=(k)=>[...new Set(data['width-trials'].map(r=>r[k]))];
    picker('series','Study',[['trials','Matched trials'],['hour','One hour · Alcove A']],'trials');
    picker('room','Room and start',values('room'),'alcove-a');
    picker('seed','Seed',values('seed'),41);
    picker('profile','Conditions',values('profile'),'nominal');
    picker('minute','Minute',[5,15,30,45,60],60);
    picker('metric','Score',[['reference_pct','Reference area'],['floor_pct','Whole floor'],['edge_pct','Edge'],['outer_wall_pct','Outer wall']],'reference_pct');
    configure=()=>{for(const {key,select} of selects)select.closest('label').hidden=(key==='minute'?v.series!=='hour':!['series','metric'].includes(key)&&v.series==='hour');};
    draw=()=>{
      const records=v.series==='hour'?data['width-hour'].filter(r=>r.seconds===+v.minute*60):
        data['width-trials'].filter(r=>r.room===v.room&&r.seed===+v.seed&&r.profile===v.profile);
      const str=records[0],plot=chart(520,156,'Traversal at three widths');
      for(const [i,r] of records.entries()){
        const y=15+i*49;
        plot.append(svgNode('text',{x:8,y:y+16},r.width_cm+' cm'),
          svgNode('rect',{x:75,y,width:335,height:20,rx:3,class:'track'}),
          svgNode('rect',{x:75,y,width:3.35*r[v.metric],height:20,rx:3,class:'teal-fill'}),
          svgNode('text',{x:505,y:y+16,'text-anchor':'end'},digits(r[v.metric])+'%'));
      }
      display.append(node('div','split',plate(prettify(v.metric.replace('_pct',''))+' · %',plot),
        factGrid([['Start',prettify(str.room)],['Conditions',prettify(str.profile)+' · '+str.seed],['Run clock',str.seconds+' s'],['Outcome',str.outcome],
          ['Reference cells',str.reference_cells],['Floor cells',str.floor_cells]])),
        tabulate(['Strip','Reference','Whole floor','Edge','Outer wall','Area'],records.map(r=>[r.width_cm+' cm',digits(r.reference_pct)+'%',digits(r.floor_pct)+'%',digits(r.edge_pct)+'%',digits(r.outer_wall_pct)+'%',digits(r.area_m2,4)+' m²']),'Scores from the same path'),
        notice(say('Read across a row to see how the choice of floor squares changes the percentage.','Each metric uses its own cell mask. The three footprints use the same reference geometry and trajectory.')));
    };
  } else if (id==='toy-stop') {
    picker('speed','Initial speed',[0,50,100,150,200,300,400].map(n=>[n,n+' mm/s']),200);
    picker('lag','Delay',[0,50,100,200,400,600].map(n=>[n,n+' ms']),100);
    picker('brake','Deceleration',[200,350,400,600,800].map(n=>[n,n+' mm/s²']),400);
    draw=()=>{
      const speed=+v.speed,delay=+v.lag/1000,a=+v.brake,time=speed/a;
      const coast=speed*delay,braking=speed*speed/(2*a);
      const rows=Array.from({length:61},(_,i)=>{
        const t=(time+delay)*i/60;
        return {ms:Math.round(t*1000),speed:Math.max(0,speed-a*Math.max(0,t-delay))};
      });
      display.append(node('div','split',plate('Speed · mm/s',lines(rows,['speed'],'mm/s',-1,{max:Math.max(50,speed)})),
        plate(say('Model distance','Integrated distance'),node('strong','big-figure',digits(coast+braking)+' mm'),
          factGrid([['During delay',digits(coast)+' mm'],['During braking',digits(braking)+' mm'],['Braking interval',digits(time*1000,1)+' ms']]))),
        node('p','formula','d = '+speed+' × '+digits(delay,2)+' + '+speed+'² / (2 × '+a+') = '+digits(coast+braking)+' mm'),
        notice(say('This example holds speed steady during the delay. It leaves out sliding, changes in grip and every real measurement. Keep Argus on HOLD.',
          'Educational constant-deceleration calculation with fixed transport delay. It excludes slip and traction limits. No physical bound follows. HOLD.')));
    };
  } else if (id==='sweep-fit') {
    const motions=[['any','All moves'],['small_translation','Short straight step'],['small_turn','Small turn'],
      ['combined_left','Move and turn left'],['combined_right','Move and turn right'],
      ['near_limit_left','Hard left'],['near_limit_right','Hard right']];
    const rooms=[['any','All rooms'],['lounge','Lounge'],['doorway','Doorway'],['dining','Dining']];
    const truth=[['any','All pairs'],['motion','Moving'],['stationary','At rest']];
    const rule=[['baseline','Current'],['symmetric_edges','Both endpoints'],['residual_ties','Residual ties'],
      ['symmetric_edges_and_residual_ties','Both changes']];
    picker('study','Experiment',[['matrix','Match rates'],['mirror','Reflected rooms'],['edges','Line segments and ties']],'matrix');
    picker('room','Room',rooms,'any');
    picker('truth','Known motion',truth,'any');
    picker('trial','Paired move',motions,'any');
    picker('noise','Range noise',[['any','All levels'],['0','0 mm'],['3','3 mm'],['9','9 mm']],'any');
    picker('run','Noise draws',[['original','Original'],['repeat','Repeat']],'original');
    picker('fit','Edge rule',rule,'symmetric_edges_and_residual_ties');
    const matrixChoice=(room,truth,trial,noise)=>Object.assign(v,{room,truth,trial,noise,study:'matrix'});
    shortcut('All 597 pairs',()=>matrixChoice('any','any','any','any'));
    shortcut('Dining turn',()=>matrixChoice('dining','motion','near_limit_right','any'));
    shortcut('Doorway at rest',()=>matrixChoice('doorway','stationary','any','9'));
    shortcut('Compare reflections',()=>{v.study='mirror';v.room='any';});
    shortcut('Repeat noise',()=>{v.study='edges';v.run='repeat';v.fit='symmetric_edges_and_residual_ties';});
    configure=()=>{
      const show={matrix:['room','truth','trial','noise'],mirror:['room'],edges:['run','fit']}[v.study];
      for (const {key,select} of selects)select.closest('label').hidden=key!=='study'&&!show.includes(key);
    };
    const pairedPlot=(title,counts,total)=>{
      const graph=node('div','zero-plot');
      for(const [i,[label,n]] of counts.entries()) {
        graph.append(node('div','measure',node('span','',label),node('b','',n+' / '+total)));
        const plot=chart(600,20,label+' · '+n+' of '+total);
        plot.append(svgNode('rect',{x:0,y:4,width:600,height:12,rx:5,class:'track'}));
        if(n>0&&total>0)plot.append(svgNode('rect',{x:0,y:4,width:600*n/total,height:12,rx:4,class:i?'teal-fill':'gold-fill'}));
        graph.append(plot);
      }
      return plate(title,graph);
    };
    draw=()=>{
      if(v.study==='matrix') {
        const rows=data.groups.filter(r=>(v.room==='any'||r.room===v.room)&&(v.truth==='any'||v.truth===r.truth)
          &&(v.trial==='any'||r.trial===v.trial||r.trial==='shared')&&(v.noise==='any'||r.noise_mm===+v.noise));
        const sum=k=>rows.reduce((n,r)=>n+(r[k]??0),0);
        const n=sum('pairs'),stationary=rows.filter(r=>r.truth==='stationary').reduce((x,r)=>x+r.pairs,0);
        const known=data.motions[v.trial];
        if(known) display.append(notice((v.truth==='stationary'?
          say('The paired move is a label. The actual step was zero.','Stationary control. The matched motion label supplies the draw group only.'):
          say('For each moving pair, the axle went '+known[0]+' mm forward and '+Math.abs(known[1])+' mm '+(known[1]<0?'right':'left')+
            '. It turned '+Math.abs(known[2])+'° '+(known[2]<0?'clockwise.':'counterclockwise.'),
            'Moving truth · forward '+known[0]+' mm, left '+known[1]+' mm, yaw '+known[2]+'°.'))));
        const limit=data.stationary_flags[0]+' mm',turn=data.stationary_flags[1]+'°';
        const figure=pairedPlot(say('How many pairs lined up?','Accepted fits'),[['Current',sum('strict_matched')],['Experimental',sum('study_matched')]],n);
        display.append(node('div','split',figure,plate(say('Which pairs matched?','Joint outcomes'),
          factGrid([['Both',sum('both')],['Neither',sum('neither')],['Current only',sum('strict_only')],['Experimental only',sum('study_only')]]))));
        if (stationary) display.append(factGrid([['Stationary pairs',stationary],['Current · false motion',sum('strict_false_motion')],
          ['Experimental · false motion',sum('study_false_motion')]]),
          notice(say('The scanner stayed put in these controls. A shift over '+limit+' or a turn over '+turn+' counts as false motion.',
            'Stationary false positives exceed '+limit+' translation or '+turn+' yaw. A rejected fit contributes no error value.')));
        if(rows.some(r=>r.trial==='shared'))display.append(notice(say('Each room uses the same still, noise-free pair for every move. It counts once in the selection.',
          'The zero-noise stationary control is shared across motion groups. Each selected room contributes it only once.')));
        const nameFor=new Map([...motions,['shared','Shared control']]);
        const unit=x=>x==null?'—':String(x);
        const details=node('details','',node('summary','','Inspect '+rows.length+' result groups'));
        details.append(tabulate(['Room','Move group','Truth','Noise · mm','Pairs','Current','Experimental','Both','Neither',
          'Worst current · mm','Worst experimental · mm','Worst current · °','Worst experimental · °'],
          rows.map(r=>[prettify(r.room),nameFor.get(r.trial),r.truth,r.noise_mm,r.pairs,r.strict_matched,r.study_matched,
            r.both,r.neither,...[r.strict_worst_mm,r.study_worst_mm,r.strict_worst_deg,r.study_worst_deg].map(unit)]),'Selected registration groups'));
        display.append(details,notice(say('A dash means there was no accepted result to measure. It does not mean zero error.',
          'Worst errors are per group and conditional on acceptance. An em dash indicates no estimate.')));
      }else if(v.study==='mirror') {
        const group=Object.entries(data.mirrors).filter(([room])=>v.room==='any'||room===v.room);
        const count=k=>group.reduce((n,[,r])=>n+r[k],0);
        display.append(node('div','split',
          pairedPlot(say('Changed answers after reflection','Asymmetric decisions'),[['Current',count('strict')],['Experimental',count('study')]],87*group.length),
          plate(say('What flipped?','Orientation control'),node('p','',say(
            'The room, noise and motion flipped together. Count one disagreement if a fit accepts only one side.',
            'The driver reflects the scene and perturbed returns together. Exactly one accepted orientation contributes a disagreement.')))),
          tabulate(['Room','Verified reflections','Current disagreements','Experimental disagreements'],
            group.map(([room,r])=>[room,87,r.strict,r.study]),'Mirror comparisons'));
      }else{
        const run=data.runs[v.run],r=run.variants[v.fit],baseline=run.variants.baseline;
        const fitLabel=new Map(rule).get(v.fit);
        const gap=pairedPlot(say('Which pairs lined up?','Matched pairs'),[['Current',baseline.matches],[fitLabel,r.matches]],597);
        const err=(value,index)=>digits(value[index],3)+(index?'°':' mm');
        display.append(node('div','split',gap,plate(say('What changed?','Paired edge decisions'),
          factGrid([['Lost',r.lost_vs_baseline],['Gained',r.gained_vs_baseline],['False motion',r.false_stationary_movement],
            ['Reflection differences',r.disagreements+' / 261']]))),
          tabulate(['Rule','Matches / 597','At rest / 291','Lost','Gained','False motion','Differences / 261'],rule.map(([id,title])=>{
            const a=run.variants[id];return [title,a.matches,a.stationary_matches,a.lost_vs_baseline,a.gained_vs_baseline,a.false_stationary_movement,a.disagreements];
          }),'Edge rules'),
          plate(say('Error on the same pairs','Paired 95th percentile error'),
            node('p','',say('Use only the '+r.shared+' pairs both methods accepted. About 95% of the errors were at or below the value shown for each column.',
              'Separate translation and yaw percentiles on '+r.shared+' commonly accepted pairs. Rejections have no error estimate.')),
            tabulate(['Method','Translation','Heading'],[['Current',err(r.baseline_p95,0),err(r.baseline_p95,1)],
              [fitLabel,err(r.variant_p95,0),err(r.variant_p95,1)]],'Errors on common pairs')),
          notice('Matrix seeds · '+run.seeds.join(', ')+'   /   Reflection seed · '+run.reflection_seed));
      }
    };
  } else if (id==='layout') {
    const parts=()=>data[v.model];
    const choices=records=>records.map(p=>[p.id,p.label]);
    picker('model','Design',[['reconstruction','Reconstruction'],['proposal','Proposed layout'],['legacy','Early estimate']],'reconstruction',()=>{
      if(!parts().some(b=>b.id===v.part))v.part=parts()[0].id;
    });
    picker('plane','View',[['top','From above · x, y'],['side','Side · x, z'],['front','Front · y, z']],'top');
    const all=[...new Set(Object.values(data).flatMap(list=>list.map(b=>b.id)))];
    picker('part','Inspect part',all.map(key=>[key,key]),'lower_plate');
    const sel=selects.find(f=>f.key==='part').select;
    // Rebuild the options when the design changes. A deep link may select a part unique to another model.
    const sync=()=>{
      if(sel.dataset.design===v.model)return;
      sel.replaceChildren(...choices(parts()).map(([i,name])=>new Option(name,i)));
      sel.dataset.design=v.model;
    };
    configure=()=>{
      sync();
      if(!parts().some(b=>b.id===v.part))v.part=parts()[0].id;
    };
    shortcut('Previous part',()=>{v.part=parts()[(parts().findIndex(p=>p.id===v.part)+parts().length-1)%parts().length].id;});
    shortcut('Next part',()=>{v.part=parts()[(parts().findIndex(p=>p.id===v.part)+1)%parts().length].id;});
    const mm=x=>Math.round(x*1e5)/100;
    const vector=t=>t.map(mm).join(' × ')+' mm';
    function projection(p){
      const [x,y,z]=p.xyz_m.map(mm),[a,b,c]=p.rpy_rad;
      const [w,h,d]=p.size_m.map(q=>mm(q)/2);
      const [ca,sa,cb,sb,cc,sc]=[Math.cos(a),Math.sin(a),Math.cos(b),Math.sin(b),Math.cos(c),Math.sin(c)];
      const corners=[];
      const count=p.shape==='cylinder'?48:4;
      for(let i=0;i<count;i++)for(const height of [-d,d]){
        const rad=i*2*Math.PI/count;
        const u=count===4?(i<2?-w:w):w*Math.cos(rad);
        const sy=count===4?(i%2?-h:h):h*Math.sin(rad);
        const q=ca*sy-sa*height,r=sa*sy+ca*height;
        const nx=cb*u+sb*r,dx=x+cc*nx-sc*q,dy=y+sc*nx+cc*q,dz=z-sb*u+cb*r;
        corners.push(v.plane==='top'?[dx,-dy]:v.plane==='front'?[dy,-dz]:[dx,-dz]);
      }
      corners.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
      function half(points){
        const out=[];
        for(const p of points){
          while(out.length>1){
            const a=out.at(-2),b=out.at(-1);
            if((b[0]-a[0])*(p[1]-a[1])>(b[1]-a[1])*(p[0]-a[0]))break;
            out.pop();
          }
          out.push(p);
        }
        out.pop();return out;
      }
      return [...half(corners),...half(corners.reverse())];
    }
    draw=()=>{
      const selected=parts().find(p=>p.id===v.part);
      const outlines=parts().map(part=>({part,points:projection(part)}));
      const coords=outlines.flatMap(o=>o.points),xs=coords.map(c=>c[0]),ys=coords.map(c=>c[1]);
      const x=Math.min(...xs)-18,y=Math.min(...ys)-18,w=Math.max(...xs)-x+18,h=Math.max(...ys)-y+50;
      const svg=chart(w,h,prettify(v.model)+' envelope drawing · '+selected.label);
      svg.setAttribute('viewBox',[x,y,w,h].join(' '));
      svg.setAttribute('class','plot layout-plan');
      svg.append(svgNode('rect',{x,y,width:w,height:h,fill:'#112f33'}));
      for(let j=Math.ceil(y/50)*50;j<y+h-25;j+=50)svg.append(svgNode('path',{d:'M'+x+' '+j+'h'+w,stroke:'#22444a'}));
      for(let j=Math.ceil(x/50)*50;j<x+w;j+=50)svg.append(svgNode('path',{d:'M'+j+' '+y+'v'+(h-25),stroke:'#22444a'}));
      for(const {part,points} of outlines.sort((a,b)=>Number(a.part===selected)-Number(b.part===selected))){
        const active=part===selected;
        const shape=svgNode('polygon',{points:points.join(' '),fill:active?'#ffd077':'#7dc5c0','fill-opacity':active?.8:.11,
          stroke:active?'#ffdb8f':'#a7d2d1','stroke-width':active?2.5:.85});
        shape.append(svgNode('title',{},part.label));
        shape.addEventListener('click',()=>{v.part=part.id;render(true);});svg.append(shape);
      }
      svg.append(svgNode('path',{d:'M'+(x+20)+' '+(y+h-18)+'h50m0 -4v8m-50 -8v8',stroke:'#f0f7ee','stroke-width':2}),
        svgNode('text',{x:x+80,y:y+h-13,class:'inverse'},'50 mm'));
      display.append(node('div','split',svg,plate(selected.label,
        node('p','',prettify(v.model)+' · '+parts().length+' parts'),
        factGrid([['Size · local axes',vector(selected.size_m)],['Centre · x, y, z',selected.xyz_m.map(mm).join(', ')+' mm'],
          ['Roll, pitch, yaw',selected.rpy_rad.map(r=>digits(r,3)).join(', ')+' rad'],['Shape',prettify(selected.shape)]]),
        notice(say('Pick a part to light it up. These outlines show the space parts take up. Some dimensions came from photos.',
          'Highlight a part to inspect the projected envelope. Sizes use local axes. Assemblies use bounding boxes and rotations use roll, pitch and yaw.')))));
    };
  } else throw new Error('Unknown view');
  if(!hasTrack)toolbar.append(reset);
  restore();
  return {serialize,restore,redraw:()=>render(),destroy:()=>{halt();cancelSeek();}};
}
