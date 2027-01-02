'use strict';
// One shell and one reader. Only approved static datasets can supply an interactive view.
const book = {
  level: 'student', topics: [], tests: [], code: [], movies: [], search: {}, guides: {}, studies: [],
  current: '', date: '', serial: 0, lab: null, refresh: null, testFilter: {}, lists: {},
  labels: new Map(), head: '', anchor: '', resume: new Map(), pendingChapter: null
};
const say = (student, engineering) => book.level === 'engineering' ? engineering : student;
const page = $('page');
const params = () => new URLSearchParams(location.hash.slice(1));
const topicById = id => book.topics.find(x => x.id === id);
const pageName = {home:'Home',simulations:'Simulations',build:'Build',history:'History',tests:'Tests',files:'Library'};
const dateLabel = date => /^\d{4}-\d\d-\d\d$/.test(date) ?
  new Date(date+'T12:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}) : date;
function node(tag, cls, ...children) {
  const n=el(tag,undefined,cls);
  n.append(...children.filter(x=>x!=null));
  return n;
}
function twin(n,student,engineering) {
  book.labels.set(n,[student,engineering]);
  n.textContent=say(student,engineering);
  return n;
}
const phrase=(a,b,tag='p',cls='')=>twin(node(tag,cls),a,b);
function link(text, href, cls='') {
  const a=node('a',cls,text);a.href=href;
  if (href.startsWith('https://')) {a.target='_blank';a.rel='noopener noreferrer';}
  return a;
}
function action(label,cb,cls='') {
  const b=node('button',cls,label);b.type='button';b.addEventListener('click',cb);return b;
}
function choose(title,items,value,change) {
  const select=el('select');select.setAttribute('aria-label',title);
  for (const item of items) {
    const [key,label]=Array.isArray(item)?item:[item,item];
    select.add(new Option(label,key));
  }
  if ([...select.options].some(o=>o.value===String(value))) select.value=String(value);
  select.onchange=()=>change(select.value);
  return node('label','field',node('span','field-title',title),node('span','picker',select));
}
function tabulate(columns,rows,label='Measurements') {
  const head=node('tr','',...columns.map(x=>node('th','',x)));
  const body=node('tbody','',...rows.map(row=>node('tr','',...row.map((c,i)=>node(i?'td':'th','',c??'—')))));
  const div=node('div','table-scroll',node('table','results-table',node('thead','',head),body));
  div.setAttribute('aria-label',label);div.setAttribute('role','region');div.tabIndex=0;
  return div;
}
function message(text) {
  $('message').textContent=text; $('message').hidden=!text;
  clearTimeout(book.toast); book.toast=setTimeout(()=>{$('message').hidden=true;},4800);
}
function writeHistory(method,data,hash,privateNavigation=false) {
  try {history[method](data,'',hash);return true;}
  catch (e) {
    if(e?.name!=='SecurityError')throw e;
    let text=say('The address could not catch up. Use Copy link to save your place.',
      'The browser limited history updates. Copy link uses the current selection.');
    if(privateNavigation)text=method==='pushState' ?
      say('The browser paused navigation. Try the PC link again in a moment.',
        'The browser limited history updates. Retry the PC link when the limit clears.') :
      say('This reading changed. The address stayed the same.',
        'The browser limited address updates. The current reading stays on this PC.');
    if($('message').hidden||$('message').textContent!==text)message(text);
    return false;
  }
}
function topicControls(p,topic) {
  if(topic==='movies'&&book.lists.movies) {
    if(book.lists.movies==='All')p.delete('group');else p.set('group',book.lists.movies);
  }
  if(book.current==='topic|'+topic) {
    for(const [key,value] of Object.entries(book.lab?.serialize?.()||{}))p.set(key,String(value));
  }
}
function readingSection(topic) {
  return book.pendingChapter?.topic===topic ? book.pendingChapter.section : params().get('section');
}
function setParams(changes) {
  const p=params(),first=location.hash.slice(1).split('&')[0]||'home';
  const plain=!first.includes('=');
  if (plain) p.delete(first);
  for (const [k,v] of Object.entries(changes)) {
    if (v==null || v==='') p.delete(k); else p.set(k,v);
  }
  const topic=p.get('topic');
  if(topic&&book.current==='topic|'+topic) {
    if(book.pendingChapter?.topic===topic)p.set('section',book.pendingChapter.section);
    p.set('edition',book.level);topicControls(p,topic);
  }
  const hash='#'+(plain?first+(p.size?'&':''):'')+p.toString();
  const privateNavigation=OWNER&&(first==='owner'||first==='pc');
  if(hash===location.hash||writeHistory('replaceState',history.state,hash,privateNavigation))book.pendingChapter=null;
}
function setEdition(level,save=true) {
  const candidates=page.hidden?document.querySelectorAll('#file-content [id^="section-"]'):
    page.querySelectorAll('#experiment,.read-block,.sources,.focus-test,.test-bar,.reader-title');
  const top=document.querySelector('.topbar').getBoundingClientRect().bottom;
  const anchor=[...candidates].find(n=>n.getBoundingClientRect().bottom>=top && n.getBoundingClientRect().top<innerHeight)||
    (!page.hidden&&$(book.anchor));
  const before=anchor?anchor.getBoundingClientRect().top:null;
  book.level=level==='engineering'?'engineering':'student';
  if (save) {
    try{localStorage.setItem('argus-reading',book.level);}catch{}
    setParams({edition:book.level,...book.lab?.serialize?.()});
  }
  document.documentElement.dataset.edition=book.level;
  for (const b of document.querySelectorAll('[data-level]')) b.setAttribute('aria-pressed',String(b.dataset.level===book.level));
  for (const [n,values] of book.labels) {
    if (n.isConnected) n.textContent=say(...values);else book.labels.delete(n);
  }
  $('bound').textContent=say('Physical stopping remains unverified.','Loaded braking time and distance remain unverified.');
  if (!$('files').hidden && state.selected) {
    const open=[...$('file-context').querySelectorAll('details')].map(n=>n.open);
    updateExplanation();
    $('file-context').querySelectorAll('details').forEach((n,i)=>{n.open=!!open[i];});
  }
  book.lab?.redraw?.(); book.refresh?.();
  if (anchor && before!=null && anchor.isConnected) {
    // Round the two positions separately. A fractional scrollBy can lose a pixel on every return in WebKit.
    const topInDocument=scrollY+anchor.getBoundingClientRect().top;
    scrollTo(scrollX,Math.round(topInDocument)-Math.round(before));
  }
}
function currentRoute() {
  const p=params(),first=location.hash.slice(1).split('&')[0];
  if (p.has('topic')) return ['topic',p.get('topic')];
  if (p.has('file')) return ['files',p.get('file')];
  if (p.has('test')) return ['tests',p.get('test')];
  if (first==='owner' && OWNER) return ['owner',history.state?.item];
  if (first==='pc' && OWNER) return ['pc',''];
  if (first==='viewer') return ['files',DEFAULT_FILE];
  if (first==='library') return ['files',''];
  if (['','home','top','main'].includes(first)) return ['home',''];
  return [first,''];
}
function shareURL() {
  const [area,key]=currentRoute();
  if (area==='owner'||area==='pc'||state.owner && !$('files').hidden) return '';
  if (area==='files'&&key&&!state.files.has(key)) return '';
  if (area==='topic'&&!topicById(key)) return '';
  if (area==='tests'&&key&&!book.tests.some(m=>m.path===key)) return '';
  if (!Object.hasOwn(pageName,area) && area!=='topic') return '';
  const p=new URLSearchParams();
  if (key) p.set(({topic:'topic',files:'file',tests:'test'})[area],key);
  const section=area==='topic'?readingSection(key):params().get('section');
  if (section && (area==='topic'&&(topicById(key)?.sections.some(s=>s.id===section)||section==='experiment'&&book.lab||section==='sources') ||
      area==='files' && $('section-'+section))) p.set('section',section);
  if (area==='home' && book.homeAfter) p.set('comparison','after');
  if (area==='files' && state.source && key) p.set('view','source');
  if (area==='files' && !key && validFolder(state.folder)) p.set('folder',state.folder);
  if (area==='tests'&&!key) for(const field of ['suite','subsystem','date','version','study','platform','status']) {
    if(book.testFilter[field]) p.set(field,book.testFilter[field]);
  }
  if(area==='topic')topicControls(p,key);
  else if(book.lists[area]&&book.lists[area]!=='All')p.set('group',book.lists[area]);
  if (area==='tests' && key && book.tests.find(m=>m.path===key)?.tests.some(t=>String(t.line)===params().get('line'))) p.set('line',params().get('line'));
  const v=$('file-content').querySelector('video');
  if (area==='files' && v && Number.isFinite(v.currentTime)) p.set('t',v.currentTime.toFixed(2));
  p.set('edition',book.level);
  return publicHome+'#'+(key?'':area+'&')+p.toString();
}
function codeURL(path,line='',ref=PIN) {
  return 'https://github.com/'+CODE_REPO+'/blob/'+ref+'/'+encodedPath(path)+(line?'#L'+line:'');
}
function resource({label,target}) {
  const cut=target.indexOf(':'),scheme=target.slice(0,cut),path=target.slice(cut+1);
  if (scheme==='file') return link(label,fileHash(path));
  if (scheme==='code'||scheme==='root') return link(label+' ↗',codeURL((scheme==='code'?'robot_control/argus_avoidance/':'')+path));
  if (scheme==='tests') return link(label,'#test='+encodeURIComponent('robot_control/argus_avoidance/tests/'+path));
  return link(label,'#topic='+path);
}
function readingGuides(path) {
  return Object.hasOwn(book.guides,path)?book.guides[path]:[];
}
function installRegistry(registry) {
  if (registry?.version!==2 || registry.reference!==PIN || !/^\d{4}-\d\d-\d\d$/.test(registry.date) ||
      !Array.isArray(registry.topics) || !Array.isArray(registry.movies) || !Array.isArray(registry.commits) ||
      !Array.isArray(registry.evidence) || !registry.guides) return false;
  const records=new Map();
  for (const f of registry.evidence) {
    if (!normalPath(f?.path) || records.has(f.path) || !isRef(f.sha) ||
        !Number.isSafeInteger(f.size) || f.size<0) return false;
    records.set(f.path,f);
  }
  const required=new Set([...Object.keys(registry.guides),'notebook/data/code.json','notebook/data/tests.json']);
  if (records.size!==required.size || [...required].some(path=>!records.has(path))) return false;
  state.reviewed=records;
  Object.assign(book,{date:registry.date,topics:registry.topics,movies:registry.movies,commits:registry.commits,guides:registry.guides});
  indexGuideText();
  return true;
}
async function readEvidence(path) {
  if (!state.reviewed.has(path)) throw Error('Missing evidence identity');
  const source=await readText(path,true);
  return JSON.parse(source.text.replace(/^\uFEFF/,''));
}
function indexGuideText() {
  const words=Object.create(null);
  for(const [path,links] of Object.entries(book.guides)) {
    const text=[];
    for(const guide of links) {
      const topic=topicById(guide.topic);
      if(!topic)continue;
      const section=topic.sections.find(s=>s.id===guide.section);
      text.push(topic.title,topic.date,topic.kind,...topic.tags,guide.label);
      if(section)text.push(section.title,expand(section,'student'),expand(section,'engineering'));
    }
    const film=book.movies.find(movie=>movie.path===path);
    if(film)text.push(film.student,film.engineering,film.version);
    words[path]=text.filter(Boolean).join(' ');
  }
  book.search=words;
}
function fileTopics(path) {
  const cited=readingGuides(path);
  if (cited.length) return [...new Set(cited.map(g=>topicById(g.topic)).filter(Boolean))];
  const mapped=path.startsWith('handbook/')?'handbook':(path.startsWith('archive/')||path.startsWith('knowledge/'))?'archive-guide':
    path.startsWith('robot_control/progress/')?'field-history':path.startsWith('robot_control/firmware/')?'electronics':
    path.startsWith('notebook/')?'updating':fileKind(path)==='tests'?'checks':
    fileKind(path)==='code'?'code-reference':'manual-map';
  return [topicById(mapped)].filter(Boolean);
}
function renderFileContext(path) {
  const ctx=$('file-context');ctx.replaceChildren();
  if (state.owner) {pcContext(ctx,state.owner);return;}
  if(!state.files.has(path)) {
    ctx.append(node('strong','','No exact match'),node('p','',say('Try the filename without its folder or look for an older name in the archive.',
      'The path is missing from this listing. Refresh or check archived aliases and earlier revisions.')));
    return;
  }
  const movie=book.movies.find(x=>x.path===path), guides=readingGuides(path), topics=fileTopics(path);
  const main=topics[0], entry=guides[0];
  const block=main?.sections.find(s=>s.id===entry?.section)||main?.sections[0];
  if (movie) ctx.append(node('strong','',movie.title),node('p','',say(movie.student,movie.engineering)));
  else if (entry && block) {
    ctx.append(node('strong','',entry.kind==='data'?'Viewer data':block.title),node('p','',expand(block,book.level)));
  } else {
    const archived=path.startsWith('archive/')||path.startsWith('handbook/code/')||path.startsWith('knowledge/');
    ctx.append(node('strong','',archived?'Preserved source':'Original file'),node('p','',archived?
      say('This file belongs to an older collection. Open the guide for its place in the project. Source keeps the original wording.',
        'Archived artifact. Use the collection guide for context and the recorded revision for provenance. The source stays unchanged.'):
      say('The file browser found this item. It has no reviewed, file-specific lesson yet.',
        'Discovered path. Paired commentary for this specific file is pending.')));
  }
  if (path.startsWith('knowledge/')) {
    ctx.append(node('p','old-references',say(
      'Some old notes point to files missing from this copy of the manual. If a link appears as plain text, search Library by filename. Check the date and version of any match.',
      'Unresolved or unsupported references remain plain text. Search the filename and archived aliases, then check the source date and revision before relying on a match.')));
  }
  if (topics.length) {
    const row=node('div','link-row');
    for(const t of topics){
      const match=guides.find(v=>v.topic===t.id);
      const section=match?.section||'';
      row.append(link(t.title,'#topic='+t.id+(section?'&section='+section:'')));
    }
    if (topics.length>3) {
      const other=node('details','',node('summary','','Related guides · '+(topics.length-1)));
      const first=node('div','link-row',row.firstElementChild);
      other.append(row);ctx.append(first,other);
    } else ctx.append(row);
  }
  if (movie) ctx.append(link('All movies','#topic=movies','text-action'));
}
function mediaChapters(video,path) {
  const box=$('chapters');box.replaceChildren();
  const film=book.movies.find(m=>m.path===path);
  let stamp=params().get('t'), pending=null;
  function alive(){
    return state.selected===path && !state.owner && !$('files').hidden &&
      currentRoute()[1]===path && $('file-content').contains(video);
  }
  const apply=request=>{
    if(!alive()||request!==pending||!Number.isFinite(video.duration))return;
    request.time=Math.max(0,Math.min(video.duration,request.time));
    video.currentTime=request.time;
  };
  const seek=(time,bookmark=false)=>{
    if (!Number.isFinite(time))return;
    pending={time,bookmark,first:!Number.isFinite(video.duration)};
    if (!pending.first)apply(pending);
    else {video.preload='metadata';video.load();}
  };
  state.movieLocation=value=>{
    if(!alive()||stamp===value)return;
    stamp=value;
    seek(Number(value)||0,true);
  };
  video.addEventListener('loadedmetadata',()=>{
    const request=pending;
    if(request)requestAnimationFrame(()=>apply(request));
  });
  video.addEventListener('seeked',()=>{
    if (!alive() || video.seeking || params().get('t')!==stamp) return;
    const request=pending;
    if(request) {
      // A decoder can report the first keyframe while opening a bookmarked time.
      // Retry that initial seek once, then let the built-in controls take over.
      if(request.first && video.currentTime<.1 && request.time-video.currentTime>.12) {
        request.first=false;
        requestAnimationFrame(()=>apply(request));
        return;
      }
      pending=null;
      // Frame rounding must not walk a saved time forward on each Back/Forward visit.
      if(request.bookmark && Math.abs(video.currentTime-request.time)<.12 && request.time===Number(stamp))return;
    }
    stamp=video.currentTime.toFixed(2);
    setParams({t:stamp});
  });
  if (Number.isFinite(Number(stamp))&&Number(stamp)>0) seek(Number(stamp),true);
  for (const [time,title] of film?.chapters||[]) box.append(action(title,()=>seek(time)));
}
function expand(section,level) {
  return section[level].replace(/\{([a-z0-9_]+)\}/gi,(_,k)=>section.facts[k]);
}
function storyLink(t,lead) {
  const a=link('','#topic='+t.id,'story');
  a.append(node('span','story-mark',lead||t.kind),node('span','story-title',t.title),node('span','story-arrow','↗'));
  return a;
}
function header(kicker,title,description) {
  return node('div','page-head',node('p','eyebrow',kicker),node('h1','',title),description);
}
function homepage() {
  const panel=node('section','featured');
  const intro=node('div','intro',node('p','eyebrow hero-kicker','Argus build notebook'),
    node('h1','','Why did Stop fail?'),
    phrase('Argus is a student-built vacuum robot. In a PC test its software sent one more movement request after Stop. Step through the messages to see why.',
      'Argus is a student-built vacuum robot. In a simulated straight run, the sender committed a renewal after Stop invocation. Inspect the order of the handoff.'),
    node('div','hero-actions',link('Open the replay →','#topic=straight-stop','primary-action'),
      link('See the test evidence','#topic=straight-stop&section=checks','text-action')));
  const view=node('figure','trace first-trace');
  const switcher=node('div','line-toggle');
  const graph=node('div','home-graph');
  const caption=node('figcaption','');
  const toggle=(after,save=true)=>{
    for (const [i,b] of [...switcher.children].entries()) b.setAttribute('aria-pressed',String(i===Number(after)));
    graph.replaceChildren(zeroPlot(599,after?599:250));
    twin(caption,...(after?['The request for more time had already left. Neither version could take it back. Both Stop messages were lost.','Both senders committed a renewal before Stop. The receiver accepted it, and both Stop transmissions were dropped.']:
      ['The candidate, a test version, canceled the request for more time before it left. Both Stop messages were lost.','The candidate withdrew the renewal before commitment. Both Stop transmissions were dropped.']));
    book.homeAfter=after;
    intro.querySelector('.primary-action').href='#topic=straight-stop'+(after?'&case=renewal_after_commit_both_stops_lost':'');
    if(save) setParams({comparison:after?'after':null});
  };
  switcher.append(action('Before commitment',()=>toggle(false)),action('After commitment',()=>toggle(true)));
  view.append(node('div','trace-heading',node('span','','PHASE 1  /  30 DEC 2026'),node('span','','SIMULATION')),
    phrase('When the board set its targets to zero','First zero receiver targets','h2'),switcher,graph,caption);
  panel.append(intro,view); toggle(params().get('comparison')==='after',false);
  const featured=node('div','work-row');
  const search=action('',openSearch,'search-entry');
  search.append(node('span','search-icon'),node('span','','Find a simulation, test or file'),node('kbd','','/'));
  const paths=node('div','shelf',
    node('h2','','Try an experiment'),storyLink(topicById('missing-scan'),'01  /  LiDAR'),
    storyLink(topicById('camera-recovery'),'02  /  Camera'),storyLink(topicById('layout'),'03  /  Build'));
  const log=node('div','shelf',node('h2','','Latest evidence'),
    node('p','date','30 December 2026 · PC study'),
    phrase('The experimental sender canceled new requests in all 15 interruption cases. Both versions accepted old scans with new labels. Braking distance is still unknown.',
      'The candidate passed 15/15 cancellation schedules. Both variants failed both relabeling probes. Loaded braking distance remains unmeasured.'),
    link('Read the HOLD record →','#topic=evidence','text-action'));
  featured.append(paths,log);
  const fig=node('figure','trace older-trace',node('div','trace-heading',node('span','','Galley B · seed 73'),node('time','','26 Dec 2026')));
  fig.querySelector('time').dateTime='2026-12-26';
  const full=link('','robot_control/navigation-v36/galley-comparison.svg','trace-link');
  full.setAttribute('aria-label','Open the full-size Galley B route comparison');
  const image=el('img',undefined,'trace-image');image.alt='Simulation paths diverge at 274.2 seconds, one turning left and one right.';
  image.src='robot_control/navigation-v36/galley-comparison.svg';image.width=920;image.height=600;image.loading='lazy';
  full.append(image);fig.append(full,phrase('V3.5 stopped early. V3.6 chose the other turn and reached the timer.',
    'Under matched slip and lag, V3.5 terminated early while V3.6 reached the time limit.','figcaption'));
  const version=node('section','snapshot',node('h2','','V3.7 simulation results'),node('time','','27 Dec 2026'));
  version.querySelector('time').dateTime='2026-12-27';
  const metrics=node('dl','metrics');
  for(const [title,value] of [['Five-minute timer finishes','48/48'],['Mean floor traversed','23.65%'],['Prolonged spins','3']])
    metrics.append(node('div','',node('dt','',title),node('dd','',value)));
  version.append(metrics,phrase('Reaching the timer tells us how long the model ran. It missed most of the floor.',
    'Timer completion measures endurance. Reference traversal remained below one quarter.'),
    link('V3.7 reliability checks',fileHash('robot_control/navigation-v37/RESULTS.md'),'text-action'));
  page.append(search,panel,featured,node('div','work-row previous-run',fig,version),
    node('div','link-row foot-links',link('Passive sensor check',fileHash('robot_control/progress/2026-12-28-passive-sensor-check.md')),
      link('24 Dec home handoff',fileHash('robot_control/navigation-v31/HANDOFF-HOME-2026-12-24.md')),
      link('Compare runs',fileHash('robot_control/navigation-v36/RESULTS.md')),link('Older dashboard','dashboard/index.html'),
      link('Handbook dashboard','handbook/code/dashboard/index.html')));
}

function collection(area) {
  const info={
    simulations:['Simulations & replays','Choose a recorded run, a model you can change or a stationary observation. All the controls here work on saved or generated data.',
      'Inspect recorded trials, recalculated models and stationary analyses. No view communicates with hardware.'],
    build:['Inside Argus','Compare the drawings with what people actually saw on the robot. The dates matter because the design changed.',
      'Compare reconstruction, proposed assemblies and dated hardware observations. Design revisions and installed revisions have separate evidence.'],
    history:['Project history','Trace a change back to the run, drawing or source that explains it. Check the dates on the older guides.',
      'Follow the chronology from archived proposals and observations to matched offline trials and preserved revisions.']
  }[area];
  page.append(header('Argus Vac  /  '+pageName[area],info[0],phrase(info[1],info[2])));
  const list=node('div','chapter-list');
  const items=book.topics.filter(t=>t.area===area);
  if (area==='history') items.sort((a,b)=>b.date.localeCompare(a.date));
  const options=['All',...new Set(items.map(t=>t.kind))];
  const bar=node('div','filterline');
  function draw(value) {
    book.lists[area]=value;
    for(const b of bar.children)b.setAttribute('aria-pressed',String(b.textContent===value));
    list.replaceChildren();
    for (const t of items.filter(t=>value==='All'||t.kind===value)) {
      const a=link('','#topic='+t.id,'chapter');
      const block=t.sections[0];
      a.append(node('span','chapter-meta',node('span','date',dateLabel(t.date)),node('span','kind',t.kind)),
        node('div','',node('h2','',t.title),phrase(expand(block,'student'),expand(block,'engineering'))),
        node('span','story-arrow','→')); list.append(a);
    }
  }
  for(const name of options)bar.append(action(name,()=>{draw(name);setParams({group:name==='All'?null:name});}));
  const group=params().get('group');
  draw(options.includes(group)?group:'All'); page.append(bar,list);
  if (area==='history') {
    page.append(node('h2','group-title','Dated experiments'));
    const timeline=node('div','chronology');
    for(const t of book.topics.filter(t=>t.area!=='history').sort((a,b)=>b.date.localeCompare(a.date))) timeline.append(storyLink(t,dateLabel(t.date)));
    page.append(timeline,node('h2','group-title','Recorded revisions'));
    for (const c of book.commits) {
      const a=link('','https://github.com/minesoil/'+c.repo+'/commit/'+c.ref,'story');
      a.append(node('span','story-mark',dateLabel(c.date)),node('span','story-title',c.label),node('code','',c.ref.slice(0,7)+' ↗'));page.append(a);
    }
  }
}
function sectionNode(key) {return key==='experiment'?$('experiment'):$('read-'+key);}
function gotoSection(key) {
  if (!key) {book.anchor='';return;}
  const n=sectionNode(key);
  if (!n) return;
  book.anchor=n.id;n.focus({preventScroll:true});n.scrollIntoView();
}
function refreshCodeHead(t,holder) {
  const stamp = () => {
    holder.replaceChildren(
      node('p','',node('b','','Reviewed source · '),link(PIN.slice(0,12)+' ↗','https://github.com/'+CODE_REPO+'/tree/'+PIN)),
      node('p','',node('b','','Current main · '),
        link(book.head?book.head.slice(0,12)+' ↗':'Check GitHub ↗','https://github.com/'+CODE_REPO+'/tree/main')),
      phrase('The branch can advance. All experiment links keep their reviewed revision.',
        'The branch tip is mutable. The reference snapshot and study links remain commit-pinned.'),
      link('Download the reference ZIP ↗','https://github.com/'+CODE_REPO+'/archive/'+PIN+'.zip','text-action'));
  };stamp();
  if (!OWNER) jsonFetch('https://api.github.com/repos/'+CODE_REPO+'/branches/main').then(d=>{
    if (isRef(d.commit?.sha) && holder.isConnected) {book.head=d.commit.sha;stamp();}
  }).catch(()=>{});
}
async function topicView(topic,seq) {
  const id=topic.id;
  const chapter=node('nav','crumbs',link('← '+pageName[topic.area],'#'+topic.area),node('span','date',dateLabel(topic.date)),node('span','kind',topic.kind));
  chapter.setAttribute('aria-label','Topic path');
  const rail=node('aside','rail',node('h2','','On this page'));
  const content=node('article','reading');
  const jumpList=node('div','link-row reading-links',link('Library','#files'));
  if(topic.sections.length) jumpList.prepend(link('Read the explanation','#topic='+id+'&section='+topic.sections[0].id));
  jumpList.append(link('Evidence & source','#topic='+id+'&section=sources'));
  const viewer=node('section','experiment');viewer.id='experiment';viewer.tabIndex=-1;
  if (topic.view) {
    viewer.append(phrase('Loading the saved example…','Loading the recorded dataset…'));
    rail.append(link('Experiment','#topic='+id+'&section=experiment'));
  }
  const sourcebox=node('section','sources',node('h2','','Evidence & source'));
  sourcebox.id='read-sources';sourcebox.tabIndex=-1;
  for(const r of topic.links)sourcebox.append(resource(r));
  if(OWNER && pcTopics.has(id)) {
    const records=pcTopics.get(id);
    const sources=[...records].filter(key=>pcReadings(privateItems.get(key)).some(g=>g.topic===id&&g.relation==='study-source'));
    if (sources.length) sourcebox.append(action('Study records on this PC · '+sources.length,()=>openPC(id,'study-source')));
    sourcebox.append(action('Related files on this PC · '+records.size,()=>openPC(id)));
  }
  if (topic.dataset) sourcebox.append(link('View the data behind this page',fileHash(topic.dataset)));
  sourcebox.append(link('Exact topic source',fileHash('notebook/topics/'+id+'.json')));
  const preface=node('div','reader-title',chapter,node('h1','',topic.title));
  if (topic.view) preface.append(phrase(topic.help.student,topic.help.engineering,'p','lede'));
  preface.append(jumpList);page.append(preface);
  if (topic.view) page.append(viewer);
  if (id==='school-lab') page.append(phrase('Choose any of the eight experiments below. Each one opens with the original study’s controls and a link back to this guide.','Select a study to inspect the recorded inputs, decision point and evidence. Each viewer links back to the collection.'));
  if (id==='code-reference') {
    const stamp=node('div','reference');
    page.append(stamp);refreshCodeHead(topic,stamp);
  }
  if (id==='school-lab') {
    const shelf=node('div','lab-menu');
    for (const key of topic.related) {
      const t=topicById(key);shelf.append(storyLink(t,t.kind));
    }
    page.append(shelf);
  }
  if (id==='movies') renderCinema(page);
  for (const block of topic.sections) {
    const section=node('section','read-block'+(block.severity==='hold'?' caution':''));
    section.id='read-'+block.id;section.tabIndex=-1;section.dataset.section=block.id;
    const a=link(block.title,'#topic='+id+'&section='+block.id);
    rail.append(a);
    if (block.severity==='hold') section.append(node('span','warning-label','HOLD'));
    section.append(node('h2','',block.title),phrase(expand(block,'student'),expand(block,'engineering')));
    if (block.code) {
      const pre=node('pre','',node('code','',block.code));pre.tabIndex=0;pre.setAttribute('aria-label','Offline reproduction');section.append(pre);
    }
    if (block.table) section.append(tabulate(block.table[0],block.table.slice(1),block.title));
    content.append(section);
  }
  if (id==='code-reference') renderCodeCatalogue(content);
  if (topicById('school-lab')?.related.includes(id) && !topic.related.includes('school-lab')) rail.prepend(link('Eight December experiments','#topic=school-lab'));
  if (id==='updating') content.append(link('Read the full update guide',fileHash('notebook/README.md'),'text-action'));
  if (id==='archive-guide') content.append(node('div','link-row',link('Earlier dashboard','dashboard/index.html'),link('Handbook edition','handbook/code/dashboard/index.html')));
  if (id!=='movies') {
    const films=book.movies.filter(m=>m.topic===id);
    if (films.length) content.append(node('h2','group-title','Watch this comparison'),...films.map(movieRow));
  }
  if (topic.related.length && id!=='school-lab') {
    const related=node('section','related',node('h2','','Continue reading'));
    for(const k of topic.related) related.append(storyLink(topicById(k)));
    content.append(related);
  }
  rail.append(sourcebox);
  page.append(node('div','reader-grid',content,rail));
  if (topic.view) {
    try {
      const data=topic.inputs ? Object.fromEntries(await Promise.all(Object.entries(topic.inputs).map(
        async ([key,path])=>[key,await readEvidence(path)]))) : topic.dataset ? await readEvidence(topic.dataset):null;
      if (seq!==book.serial) return;
      viewer.replaceChildren();
      book.lab=makeLab(viewer,topic,data);
    }catch(err) {
      if(seq!==book.serial)return;
      console.error('Example unavailable',topic.id,err.name);
      viewer.replaceChildren(phrase('We could not check or open this example. Read the explanation below or retry with a fresh copy.',
        'The viewer could not load a verified dataset. The reading and evidence links remain available.'),action('Retry example',()=>navigate(true)));
    }
  }
  if(seq===book.serial)gotoSection(readingSection(id));
}
function movieRow(m) {
  const a=link('',fileHash(m.path),'movie-row');
  a.append(node('span','eyebrow',m.version+'  /  MP4'),node('b','',m.title),phrase(m.student,m.engineering,'span','movie-copy'),node('span','movie-action','Watch →'));
  return a;
}
function renderCinema(holder) {
  const row=node('div','filterline'), list=node('div','movie-list');
  const groups=['All',...new Set(book.movies.map(m=>m.version))];
  function show(k){
    book.lists.movies=k;
    for (const b of row.children) b.setAttribute('aria-pressed',String(b.textContent===k));
    list.replaceChildren(...book.movies.filter(m=>k==='All'||m.version===k).map(movieRow));
  }
  for (const group of groups) row.append(action(group,()=>{show(group);setParams({group:group==='All'?null:group});}));
  const filter=params().get('group');
  show(groups.includes(filter)?filter:'All');holder.append(row,list);
}
function renderCodeCatalogue(parent) {
  if (!book.code.length) {
    parent.append(phrase('We could not check the source index. Reload the page or open the reviewed source on GitHub.',
      'Source index unavailable or inconsistent with the reviewed revision. Use the commit link above.','p','notice'));
    return;
  }
  const list=node('div','results-list');
  const input=el('input');input.type='search';input.placeholder='Filter paths at '+PIN.slice(0,7);input.setAttribute('aria-label','Filter reference paths');
  const draw=()=>{
    const rows=book.code.filter(f=>f.path.toLowerCase().includes(input.value.toLowerCase()));
    list.replaceChildren(...rows.map(f=>link(f.path+' ↗',codeURL(f.path),'source-path')));
  };
  input.oninput=draw;draw();
  parent.append(node('h2','group-title','Pinned project files'),node('label','search',input),list);
}
function findTest(path) {return book.tests.find(t=>t.path===path);}
function testLink(m,n) {return '#test='+encodeURIComponent(m.path)+(n?'&line='+n.line:'');}
function testView(key) {
  if (!book.tests.length) {
    page.append(header('Test evidence','Test index unavailable',phrase('We could not check the test index. Reload the page to see the recorded results.',
      'The test index is missing or differs from the reviewed copy. Reload before drawing conclusions.')),
      link('Read the test guide','#topic=checks'));
    return;
  }
  const m=findTest(key);
  if (key&&!m) {unavailable();return;}
  if (m) {
    const line=params().get('line'),item=m.tests.find(t=>String(t.line)===line);
    page.append(node('nav','crumbs',link('← Tests','#tests'),node('span','kind',m.suite),node('span','date',m.date||'')),
      header(m.subsystem+'  /  '+m.version,m.title,phrase(m.student,m.engineering)),
      node('div','link-row',link('Read this test file ↗',codeURL(m.path)),link('Test evidence guide','#topic=checks'),
        link('Full index source',fileHash('notebook/data/tests.json'))));
    if (line && !item) page.append(phrase('That line does not point to a listed check. Choose a check from this file below.',
      'The requested line has no indexed test at this revision. The full module is shown.','p','notice'));
    if (item) {
      const details=node('section','focus-test',node('h2','',item.name),node('b','kind',item.status),link('Source at line '+item.line+' ↗',codeURL(m.path,item.line),'text-action'));
      const study=book.studies.find(s=>s.id===item.study);
      if(study) details.append(phrase(study.student,study.engineering));
      else details.append(phrase('No reviewed result here ties this exact check to a run. Read its expected value in the source.',
        'No matched run receipt for this test. The assertion specifies expected behavior only.'));
      if (item.history?.length) details.append(tabulate(['Platform','Recorded result','Revision'],item.history.map(row=>{
        const run=book.studies.find(s=>s.id===row.study);
        return [row.platform,row.status,run?link(run.ref.slice(0,7)+' ↗',codeURL(m.path,item.line,run.ref)):row.study];
      }),'Results for this check'));
      if (item.id && /^tests\.[A-Za-z0-9_.]+$/.test(item.id)) {
        details.append(phrase('On an offline PC, start in robot_control/argus_avoidance at the linked version. Read the test for its setup and expected answer before using this command.',
          'Run this unittest from robot_control/argus_avoidance at the pinned revision in an isolated offline environment. The linked assertion defines the fixture and expected result.'));
        const pre=node('pre','',node('code','','python -B -m unittest -v '+item.id));pre.tabIndex=0;pre.setAttribute('aria-label','Offline test selector');
        details.append(pre);
      }
      page.append(details);
    }
    const related=book.topics.filter(t=>t.links.some(l=>l.target==='tests:'+m.path.split('/').pop()||l.target==='root:'+m.path||l.target==='code:'+m.path.replace('robot_control/argus_avoidance/','')));
    if(related.length)page.append(node('div','link-row',...related.map(t=>link(t.title,'#topic='+t.id))));
    const rows=m.tests.map(t=>[link(t.name,testLink(m,t)),t.history?.some(h=>h.status==='skipped')?t.status+' · earlier skip':t.status,t.study||'—',link('L'+t.line+' ↗',codeURL(m.path,t.line))]);
    if (item?.history?.some(h=>h.status==='skipped')) page.append(link('Why this check also has a skip','#topic=checks','text-action'));
    page.append(node('h2','group-title','Checks in this file'));
    if(rows.length)page.append(tabulate(['Check','Evidence','Study','Source'],rows,'Named tests'));
    else page.append(phrase('This file supports a test. No separate test names are listed.','Supporting fixture. No independently enumerated case names.'));
    return;
  }
  page.append(header('Software  /  Evidence','Tests',phrase('Find the file that checks a behavior, then compare what it expects with the recorded result.',
    'Trace a check from subsystem and revision to its assertion and any matched run receipt.')));
  const summary=node('div','test-summary');
  for(const s of book.studies)summary.append(node('div','study',node('span','date',s.date),node('h2','',s.title),
    phrase(s.student,s.engineering),link('Pinned evidence ↗',codeURL(s.path,'',s.ref))));
  const overview=node('details','run-overview',node('summary','','Study reports · '+book.studies.length),summary);
  const bar=node('div','test-bar'),list=node('div','test-list'),count=node('p','count test-count');
  count.setAttribute('role','status');
  const search=el('input');search.type='search';search.placeholder='Check or filename';search.setAttribute('aria-label','Filter tests');
  search.autocomplete='off';search.spellcheck=false;
  search.value=book.testFilter.q||'';search.oninput=()=>{book.testFilter.q=search.value;draw();};
  bar.append(node('label','field',node('span','field-title','Name or behavior'),search));
  const historyFor=t=>t.history?.length?t.history:[{study:t.study,status:t.status}];
  const records=book.tests.flatMap(m=>m.tests.flatMap(historyFor));
  const compact=node('details','test-options',node('summary','','Filter by source'),node('div','test-bar'));
  const sourceFields=['suite','subsystem','version','date'];
  const filters=[['study','Study'],['platform','Platform'],['status','Run result'],['suite','Evidence type'],
    ['subsystem','Subsystem'],['version','Version'],['date','Source date']];
  const address=params();
  const explicit=filters.some(([k])=>address.has(k));
  for(const [field,title] of filters) {
    const source=sourceFields.includes(field);
    const values=[...new Set((source?book.tests:records).map(m=>m[field]).filter(Boolean))].sort();
    if(field==='status') for(const s of ['passed','failed','skipped','unverified','unavailable','inconclusive']) {
      if(!values.includes(s))values.push(s);
    }
    const requested=address.get(field);
    if (explicit)book.testFilter[field]=values.includes(requested)?requested:'';
    if (source && book.testFilter[field])compact.open=true;
    const options=field==='study'?values.map(v=>[v,book.studies.find(s=>s.id===v)?.title||v]):values;
    const select=choose(title,[['','All'],...options],book.testFilter[field]||'',v=>{
      book.testFilter[field]=v;setParams(Object.fromEntries(filters.map(([k])=>[k,book.testFilter[k]||null])));draw();
    });
    (source?compact.lastElementChild:bar).append(select);
  }
  bar.append(action('Clear filters',()=>{
    book.testFilter={};setParams(Object.fromEntries(filters.map(([k])=>[k,null])));navigate(true);
  }));
  function draw() {
    const f=book.testFilter, q=(f.q||'').trim().toLowerCase();
    const rows=[];let python=0,scenarios=0,entries=0,support=0;
    const runFilter=f.platform||f.study||f.status;
    const check=r=>(!f.status||f.status===r.status)&&(!f.platform||f.platform===r.platform)&&(!f.study||f.study===r.study);
    for (const m of book.tests) {
      if (sourceFields.some(k=>f[k]&&f[k]!==m[k])) continue;
      const direct=matches([m.title,m.path,m.subsystem,m.student,m.engineering,m.date,m.version,m.suite],q);
      const hits=m.tests.filter(t=>(direct||matches([t.name,t.id],q))&&historyFor(t).some(check));
      if ((!direct||runFilter)&&!hits.length) continue;
      for(const t of hits) {
        if(t.kind==='entry point')entries++;
        else if(t.kind==='named scenario')scenarios++;
        else python++;
      }
      if(!m.tests.length)support++;
      const a=link('',testLink(m),'test-row');
      const label=!hits.length?'Support file':m.suite==='Python unittest'?hits.length+' named':hits.length+' check'+(hits.length===1?'':'s');
      a.append(node('span','date',m.suite+' · '+m.version),
        node('span','test-title',node('b','',m.title),node('code','',m.path.split('/').pop())),
        node('span','count',label));
      rows.push(a);
      if (q&&!direct || f.status&&f.status!=='passed' || f.platform==='Linux') {
        for (const t of hits) {
          const matching=historyFor(t).filter(check);
          const labels=[...new Set(matching.map(r=>[r.platform,r.status].filter(Boolean).join(' ')))];
          rows.push(link(t.name+' · '+labels.join(', '),testLink(m,t),'test-hit'));
        }
      }
    }
    const totals=[[rows.filter(r=>r.classList.contains('test-row')).length,'file'],[python,'Python test'],
      [scenarios,'named scenario'],[entries,'entry point'],[support,'support file']];
    count.textContent=totals.filter(([n],i)=>!i||n>0).map(([n,k])=>n.toLocaleString('en-US')+' '+k+(n===1?'':'s')).join(' · ');
    list.replaceChildren(...rows);
    if (!rows.length) list.append(phrase('No matching checks are recorded. Try fewer filters. An empty list cannot prove a test passed.',
      'No indexed cases match this combination. Missing evidence cannot establish a passing result.'));
  }
  draw();
  page.append(node('div','link-row',link('How to read results','#topic=checks'),link('Stop gates','#topic=straight-stop&section=checks'),
    link('Stationary evidence','#topic=morning-scan-alignment'),link('Powered observations','#topic=field-history')),
    overview,bar,compact,count,list);
}

function matches(parts,query) {
  const text=parts.filter(Boolean).join(' ').normalize('NFKC').toLowerCase();
  return query.normalize('NFKC').toLowerCase().split(/\s+/).every(word=>text.includes(word));
}
function openSearch() {
  if (!$('finder').open) $('finder').showModal();
  searchAll(); $('query').focus();$('query').select();
}
function searchAll() {
  const box=$('results'),q=$('query').value.trim().toLowerCase(),kind=$('search-in').value;
  const found=[];
  const add=(type,title,hint,target,extra=[],priority=1,ownerId='')=>{
    if (kind!=='all'&&kind!==type || !matches([title,hint,...extra],q)) return;
    found.push({type,title,hint,target,priority:priority+(title.toLowerCase().includes(q)?0:5),ownerId});
  };
  for(const t of book.topics) add('topic',t.title,t.kind+' · '+t.date,'#topic='+t.id,
    [...t.tags,t.id,...t.sections.flatMap(s=>[s.title,expand(s,'student'),expand(s,'engineering')])],t.id==='straight-stop'?0:1);
  for(const m of book.tests) {
    add('test',m.title,m.path,testLink(m),[m.subsystem,m.version,m.student,m.engineering],2);
    if (q) for(const t of m.tests) add('test',t.name,m.title+' · '+t.status,testLink(m,t),[m.path.split('/').pop()],4);
  }
  for(const m of book.movies) add('file',m.title,m.version+' · Simulation movie',fileHash(m.path),[m.path,m.student,m.engineering],2);
  for(const [path] of state.files) {
    const alias=state.aliases.get(path)||[];
    add('file',path.split('/').pop(),path,fileHash(path),[...alias.flatMap(r=>[r.title,r.source,r.original_name,r.date]),book.search[path],
        ...readingGuides(path).flatMap(g=>[g.label,topicById(g.topic)?.date,...(topicById(g.topic)?.tags||[])])],3);
  }
  for(const m of book.code) add('code',m.path.split('/').pop(),m.path,codeURL(m.path),[],4);
  if (OWNER && (q||kind==='pc') && ['all','pc','file'].includes(kind)) {
    const terms=q.normalize('NFKC').split(/\s+/);
    for(const it of privateItems.values()) {
      if(!terms.every(term=>pcTerms.get(it.id)?.includes(term)))continue;
      const guide=pcReadings(it).find(r=>r.relation==='original-viewer');
      const hint=['On this PC',guide?topicById(guide.topic).title:pcSource(it.sourceFamily),pcDate(it)].filter(Boolean).join(' · ');
      found.push({type:'file',title:it.title,hint,ownerId:it.id,priority:it.title.toLowerCase().includes(q)?3:8});
    }
  }
  found.sort((a,b)=>a.priority-b.priority);
  box.replaceChildren();
  $('result-count').textContent=found.length+' matches';
  let shown=0;
  function more() {
    const group=found.slice(shown,shown+40); shown+=group.length;
    for (const r of group) {
      const a=r.ownerId?action('',()=>{ $('finder').close();openOwner(r.ownerId); },'search-result'):link('',r.target,'search-result');
      a.append(node('span','kind',({topic:'Guide',test:'Test',file:'File',code:'Code ↗'})[r.type]),
        node('span','',node('b','',r.title),node('small','',r.hint)));
      box.append(a);
    }
    if (shown<found.length) box.append(action('Show more matches',e=>{e.currentTarget.remove();more();}));
  }
  more();
  if (!found.length) box.append(phrase('Nothing matched. Try a shorter name or choose Everything.',
    'No entries matched the terms and scope. Broaden the filter or search by path.'));
}
function ownerURL(item,operation) {
  if (!OWNER || !privateItems.has(item.id)) throw Error('No local entry');
  return new URL('_library/'+operation+'/'+encodeURIComponent(item.id),document.baseURI).href;
}
const pcDefaults={area:'',format:'',source:'',access:'',topic:'',connection:'',sort:'name'};
const pc={...pcDefaults};
const pcRoles={
  'original-viewer':'Original viewer','study-source':'Study record','earlier-viewer':'Earlier viewer','listed-dependency':'Viewer dependency',
  'pinned-source':'Pinned code','identical-file':'Same file in the manual','collection-context':'Related collection'
};
const pcTerms=new Map();
const pcTopics=new Map();
const pcDates=m=>m.recordDates?.length?m.recordDates:m.date?[m.date]:[];
const pcAccess=m=>m.canDownload?'File available for checking':'Index only';
const pcSource=value=>{
  const [kind,...words]=(value||'Other').split(':');
  const tail=words.join(':').replace(/[-_]/g,' ');
  const prefix=({pc:'PC',git:'Git',source:'Source',name:'Found in',catalog:'Catalog',zip:'ZIP archive'})[kind]||kind;
  return prefix+(tail?' · '+tail:'');
};
const pcFamilies=m=>m.sourceFamilies?.length?m.sourceFamilies:[m.sourceFamily].filter(Boolean);
const pcReadings=m=>(m.readingSections||[]).filter(r=>topicById(r.topic));
const pcDate=m=>pcDates(m).at(-1)||'';
function preparePC() {
  for(const item of privateItems.values()) {
    const guides=pcReadings(item);
    for(const {topic} of guides) {
      if(!pcTopics.has(topic))pcTopics.set(topic,new Set());
      pcTopics.get(topic).add(item.id);
    }
    const parts=[item.title,item.version,item.category,item.artifactType,item.evidenceType,item.disposition,
      ...pcDates(item),...(item.modifiedDates||[]),...pcFamilies(item),...pcFamilies(item).map(pcSource),
      ...item.aliases,...(item.manualFiles||[]),...(item.codeFiles||[]),...guides.map(r=>topicById(r.topic).title)];
    pcTerms.set(item.id,parts.filter(Boolean).join(' ').normalize('NFKC').toLowerCase());
  }
  if (!privateItems.size) return;
  const select=new Option('On this PC','pc');$('search-in').add(select);
  renderPCTools();
}
function renderPCTools() {
  const items=[...privateItems.values()];
  const values=get=>[...new Set(items.flatMap(get).filter(Boolean))].sort();
  const field=(key,title,options)=>choose(title,options,pc[key],v=>{
    pc[key]=v;
    if (key==='connection' && v==='unlinked' && pc.topic) {pc.topic='';renderPCTools();}
    else if (key==='topic' && v && pc.connection==='unlinked') {pc.connection='';renderPCTools();}
    renderFiles();setFileList(true);
  });
  const types=values(m=>m.artifactType).map(x=>[x,x==='html'?'HTML':x[0].toUpperCase()+x.slice(1)]);
  const choices=book.topics.filter(t=>pcTopics.has(t.id)).map(t=>[t.id,t.title]);
  const roles=new Set(items.flatMap(m=>pcReadings(m).map(g=>g.relation)));
  const options=Object.entries(pcRoles).filter(([key])=>roles.has(key));
  $('pc-options').replaceChildren(
    field('area','Area',[['','All areas'],...values(m=>m.category)]),
    field('format','Format',[['','All formats'],...types]),
    field('access','Access',[['','All records'],['read','With file access'],['index','Index only']]),
    field('source','Collection',[['','All collections'],...values(pcFamilies).map(v=>[v,pcSource(v)])]),
    ...(choices.length?[field('topic','Related guide',[['','All guides'],...choices]),
      field('connection','Connection',[['','All connections'],...options,['unlinked','No guide yet']])]:[]),
    field('sort','Order',[['name','Filename'],['date','Record date, newest first'],['size','Largest files first']]),
    action('Clear PC filters',()=>browsePC({})));
}
function browsePC(preset) {
  Object.assign(pc,pcDefaults,preset);
  $('search').value='';
  renderPCTools();renderFiles();setFileList(true);
  if (matchMedia('(max-width:930px)').matches) $('file-list-toggle').scrollIntoView({block:'center'});
}
function openPC(topic='',connection='') {
  if (!OWNER||!privateItems.size) return;
  if (topic && !pcTopics.has(topic)) return;
  if(currentRoute()[0]!=='pc'&&!writeHistory('pushState',null,'#pc',true))return;
  if (topic) {
    Object.assign(pc,pcDefaults,{topic,connection});
    $('search').value='';
  }
  void navigate(true);
}
function pcOverview() {
  if (!OWNER || !privateItems.size) {page.hidden=false;$('files').hidden=true;unavailable();return;}
  ++state.request;
  endFileFind();state.movieLocation=null;
  state.owner=null;state.ready=false;state.selected='';state.text='';
  if(state.objectURL){URL.revokeObjectURL(state.objectURL);state.objectURL='';}
  for(const id of ['file-content','file-context','file-evidence','chapters']) $(id).replaceChildren();
  for(const id of ['download','github-file']) $(id).removeAttribute('href');
  $('copy').disabled=true;
  if (state.folder) {state.folder='';$('search').value='';}
  const items=[...privateItems.values()];
  renderPCTools();
  const overview=$('pc-overview'), count=items.length.toLocaleString('en-US');
  const readable=items.filter(m=>m.canDownload).length.toLocaleString('en-US');
  overview.replaceChildren(node('p','eyebrow','Private library'),node('h3','','On this PC'),
    phrase(count+' records, including '+readable+' with a file to check. Choose a name to open the saved copy. Each time you open a file, the library checks that its bytes still match the index.',
      count+' grouped records. '+readable+' have an eligible byte source. The server verifies each requested file against its recorded size and digest before returning it.'),
    node('div','link-row',...['Simulations','Tests','Build','History'].filter(area=>items.some(m=>m.category===area))
      .map(area=>action(area,()=>browsePC({area}))),
      ...(pcTopics.size?[action('Original viewers',()=>browsePC({connection:'original-viewer'})),
        action('Study records',()=>browsePC({connection:'study-source'}))]:[]),
      action('All PC records',()=>browsePC({}))),
    node('h4','','How to read a match'),
    phrase('Two files can share a name and still show different runs. The index groups copies only when their contents match. A record date describes a source. The PC may have saved a copy much later.',
      'Matching digests group byte-identical copies. Record dates and filesystem modification dates are separate. A matching source or test cannot confirm what was installed or run.'),
    phrase('A study record goes with a specific experiment. A related collection gives you background from the same project folder. Neither label tells you whether a test passed.',
      'Study records link to a specific reading. Collection links identify the source group. Check file identity and reported outcomes separately.'),
    phrase('Index only means the record is here, but this library cannot open the original. Private items have no public share link.',
      'Index-only entries have no approved byte source. Private queries and selections stay out of public links.'),
    link('Return to the public collection','#files','text-action'));
  filterFiles('owner');
}
function pcConnection(m) {
  if (!pc.connection) return true;
  const guides=pcReadings(m);
  if (pc.connection==='unlinked') return !guides.length;
  return guides.some(g=>g.relation===pc.connection && (!pc.topic || g.topic===pc.topic));
}
function renderOwnerRows(q) {
  const terms=q.normalize('NFKC').toLowerCase().split(/\s+/);
  const items=[...privateItems.values()].filter(m=>
    (!pc.area||m.category===pc.area) && (!pc.format||m.artifactType===pc.format) &&
    (!pc.access||m.canDownload===(pc.access==='read')) &&
    (!pc.source||pcFamilies(m).includes(pc.source)) && (!pc.topic||pcTopics.get(pc.topic)?.has(m.id)) && pcConnection(m) &&
    (!q||terms.every(term=>pcTerms.get(m.id)?.includes(term))));
  if (pc.sort==='date')items.sort((a,b)=>pcDate(b).localeCompare(pcDate(a)));
  else if (pc.sort==='size')items.sort((a,b)=>(b.bytes??-1)-(a.bytes??-1));
  const filters=['area','format','source','access','topic','connection'].filter(k=>pc[k]).length;
  $('pc-tool-label').textContent=filters?'Filter PC files · '+filters+' applied':'Filter PC files';
  $('file-count').textContent=items.length+' / '+privateItems.size;
  const list=$('file-tree');list.replaceChildren();
  if (pc.topic && topicById(pc.topic))list.append(node('div','pc-origin',link(topicById(pc.topic).title,'#topic='+pc.topic),
    action('Clear guide',()=>{pc.topic='';renderPCTools();renderFiles();})));
  let offset=0;
  function more() {
    for (const item of items.slice(offset,offset+50)) {
      const b=action('',()=>openOwner(item.id),'search-result pc-item');
      if(item===state.owner)b.setAttribute('aria-current','page');
      const parts=[pcSource(item.sourceFamily),pcDate(item),!item.canDownload?'Index only':item.category];
      const matches=pcReadings(item).filter(g=>(!pc.topic||pc.topic===g.topic)&&(!pc.connection||pc.connection===g.relation));
      const guide=matches.find(r=>r.relation==='original-viewer')||matches.find(r=>r.relation==='earlier-viewer')||
        matches.find(r=>r.relation==='study-source');
      if(guide)parts.unshift(pcRoles[guide.relation],topicById(guide.topic).title);
      else if((pc.topic || pc.connection) && matches.length)parts.unshift(pcRoles[matches[0].relation]);
      b.append(node('span','',node('b','',item.title),node('small','',parts.filter(Boolean).join(' · '))));
      list.append(b);
    }
    offset+=50;
    if (items.length>offset)list.append(action('More files',e=>{e.currentTarget.remove();more();}));
  }
  more();
  if (!items.length) list.append(phrase('No matching PC files. Try a shorter name or clear the filters.',
    'No local records matched the query and filters.','p','empty'),action('Clear search and filters',()=>browsePC({})));
}
function pcContext(ctx,item) {
  ctx.append(node('strong','','PC only'),document.createTextNode(' · '+say('File access stays on this PC.',
    'Private record. The public notebook does not include the local index.')));
  const group=node('div','link-row');
  group.append(link('Browse PC files','#pc'));
  const seen=new Set();
  const priority=[pc.connection,...Object.keys(pcRoles)];
  const rank=g=>(pc.topic===g.topic?0:priority.length)+priority.indexOf(g.relation);
  for(const g of pcReadings(item).sort((a,b)=>rank(a)-rank(b))){
    const target='#topic='+g.topic+'&section='+g.section;
    if(seen.has(target))continue;
    seen.add(target);
    const t=topicById(g.topic);
    const title=t.sections.find(s=>s.id===g.section)?.title||(g.section==='sources'?'Evidence & source':'Experiment');
    group.append(link([pcRoles[g.relation]||'Reading',t.title,title].join(' · '),target));
  }
  for(const path of item.testFiles||[]) {
    const m=book.tests.find(v=>v.path===path);
    if(m) group.append(link('Inspect tests · '+m.title,testLink(m)));
  }
  ctx.append(group);
  const detail=node('details','pc-identity',node('summary','','Sources, dates and matching copies'));
  const rows=[['Collection',pcFamilies(item).map(pcSource).join(', ')],['Version',item.version],
    ['Recorded dates',pcDates(item).join(', ')],['File changes (UTC)',item.modifiedDates?.join(', ')],
    ['Saved names',item.aliases.join(', ')],['Evidence',item.evidenceType]];
  const dl=node('dl','');
  for(const [term,value] of rows)if(value)dl.append(node('dt','',term),node('dd','',value));
  detail.append(dl);
  const publicFiles=(item.manualFiles||[]).filter(path=>state.files.has(path));
  const codeFiles=(item.codeFiles||[]).filter(path=>book.code.some(m=>m.path===path));
  if(publicFiles.length||codeFiles.length) {
    detail.append(node('strong','',say('Same bytes in the reviewed snapshot','Identical content in the pinned sources')),
      node('div','pc-copies',...publicFiles.map(path=>link(path,fileHash(path))),
        ...codeFiles.map(path=>link(path+' ↗',codeURL(path)))));
  }
  ctx.append(detail);
}
function openOwner(id) {
  if (!OWNER||!privateItems.has(id))return;
  if(!writeHistory('pushState',{item:id},'#owner',true))return;
  void navigate(true);
}
async function showOwner(id) {
  if(!OWNER)return;
  endFileFind();state.movieLocation=null;
  const item=privateItems.get(id);
  if (!item) {
    $('page').hidden=false;$('files').hidden=true;unavailable();return;
  }
  if (state.folder) {state.folder='';$('search').value='';}
  state.owner=item;state.ready=false;state.local=true;state.text='';state.source=true;
  filterFiles('owner');setFileList(false);$('preview-tab').disabled=true;
  if (state.objectURL) {URL.revokeObjectURL(state.objectURL);state.objectURL='';}
  state.selected=item.title;const request=++state.request;
  $('file-name').textContent=item.title;$('breadcrumb').textContent='PC only · '+item.category;
  $('file-meta').textContent=[item.artifactType,item.bytes==null?'Unknown size':item.bytes.toLocaleString()+' bytes',item.provenanceRecords+' records'].join(' · ');
  $('copy').disabled=true;$('chapters').replaceChildren();$('file-evidence').replaceChildren();
  setNotice('');updateFileLinks();updateExplanation();
  const area=$('file-content');area.setAttribute('aria-busy','true');area.replaceChildren(el('p','Opening this local record…'));
  $('viewer').focus({preventScroll:true});$('viewer').scrollIntoView();
  if (item.canDownload && item.bytes<=MAX_TEXT && /\.(?:md|txt|json|csv|py|js|html|cpp|svg|ini|ino|xml|h|css|rst|yaml|yml|jsonl|log|urdf|kcl)$/i.test(item.title)) {
    try{
      const res=await fetch(ownerURL(item,'text'),{cache:'no-store',credentials:'omit',redirect:'error'});
      if(!res.ok)throw Error();
      const text=await res.text();
      if(request!==state.request)return;
      state.text=text;$('copy').disabled=false;
    }catch {
      if(request!==state.request)return;
      setNotice('This local copy is missing, changed or unsuitable for text preview.',
        'The local artifact failed byte verification or text decoding. Recheck the local index.');
    }
  }
  if(request!==state.request)return;
  area.setAttribute('aria-busy','false');
  state.ready=true;setSource(true);
}
function renderPrivateContents(area) {
  const item=state.owner;
  const failed=event=>{
    if (state.owner!==item||!area.contains(event.target)) return;
    setNotice('This PC file could not play or display. Check whether the original changed or moved.',
      'Media unavailable. Verify the indexed bytes and check that this browser supports the format.');
  };
  if (state.text) area.append(codeView(state.text,false));
  else if (item.canDownload && /\.(png|jpg|jpeg|webp)$/i.test(item.title) && item.bytes<15000000) {
    const img=el('img');img.onerror=failed;img.alt=item.title;img.src=ownerURL(item,'preview');area.append(img);
  } else if (item.canDownload && /\.mp4$/i.test(item.title)) {
    const video=el('video');video.onerror=failed;video.controls=true;video.playsInline=true;video.preload='none';video.src=localMovie('private',item.id)||ownerURL(item,'preview');area.append(video);
  } else area.append(item.canDownload ?
    phrase('Use Raw file to save a verified copy. Active formats stay closed here.','Download only. The viewer does not execute this artifact.') :
    phrase('Only the record is available here. Read its source and status below.','Metadata only. This entry has no approved local byte route.'));
  $('file-evidence').replaceChildren();
}
function unavailable() {
  page.replaceChildren(header('Argus Vac','Page unavailable',phrase('This bookmark no longer matches a page. Try the search or browse the library.',
    'No matching stable ID was found. Check the file list for renamed or superseded records.')),
    node('div','link-row',action('Search',openSearch),link('Open Library','#files')));
}
function setMenu(open) {
  $('menu').setAttribute('aria-expanded',String(open));
  $('main-nav').classList.toggle('expanded',open);
}
async function navigate(force=false) {
  const [area,key]=currentRoute(),signature=area+'|'+(key||'');
  if(book.current!==signature)book.pendingChapter=null;
  const level=params().get('edition');
  if (level==='student'||level==='engineering')setEdition(level,false);
  setMenu(false);
  $('share').disabled=area==='owner'||area==='pc';
  if (!force && book.current===signature && area==='owner') return;
  if (!force && book.current===signature && area==='topic'&&book.lab?.restore) {
    book.lab.restore();gotoSection(readingSection(key));return;
  }
  const seq=++book.serial;
  book.current=signature;
  book.lab?.destroy?.();book.lab=null;book.refresh=null;book.anchor='';
  const library=area==='files'||area==='owner'||area==='pc';
  $('pc-overview').hidden=area!=='pc';$('viewer').hidden=area==='pc';
  if (!library) {
    endFileFind(false);
    ++state.request;
    for (const media of $('file-content').querySelectorAll('video,audio')) media.pause();
    if (state.owner) {state.owner=null;state.ready=false;state.text='';$('file-content').replaceChildren();}
  }
  page.replaceChildren();page.hidden=library;$('files').hidden=!library;
  for (const n of book.labels.keys())if(!n.isConnected)book.labels.delete(n);
  for (const a of $('main-nav').querySelectorAll('a')) {
    if (a.hash==='#'+(library?'files':topicById(key)?.area||area))a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  }
  document.title=(topicById(key)?.title||pageName[area]||(['owner','pc'].includes(area)?'PC library':'Notebook'))+' · Argus Vac';
  scrollTo(0,0);
  if (!library) $('main').focus({preventScroll:true});
  // Wait only for what this route actually uses. Late responses may update search,
  // but they must never replace the reader's current page, filter or replay position.
  if (library) {
    await book.libraryReady;
    if (area==='owner'||area==='pc') await Promise.all([book.testsReady,book.codeReady]);
    if (seq!==book.serial) return;
  } else if (area==='tests'||(area==='topic'&&key==='code-reference')) {
    page.append(phrase('Opening the saved index…','Checking the index against the reviewed copy…'));
    await (area==='tests'?book.testsReady:book.codeReady);
    if (seq!==book.serial) return;
    page.replaceChildren();
  }
  if (!book.date && !library) {
    page.append(header('Argus Vac','Notebook data unavailable',phrase('The library still works. Refresh to try the lessons again.',
      'The lesson registry is missing or incomplete. The original file reader is available.')),link('Open Library','#files'));
  }
  else if (area==='home') homepage();
  else if (area==='files') {
    if(state.filter==='owner'){$('search').value='';filterFiles('all');}
    await route({reveal:!!key});
    if (!key && !state.folder && matchMedia('(max-width: 930px)').matches) setFileList(false);
  } else if (area==='pc') pcOverview();
  else if (area==='owner') await showOwner(key);
  else if (area==='topic' && topicById(key)) await topicView(topicById(key),seq);
  else if (area==='tests')testView(key);
  else if (['simulations','build','history'].includes(area)) collection(area);
  else unavailable();
}
function events() {
  // Text enlargement can turn the single-row header into two or three rows.
  const header=document.querySelector('.topbar');
  const reportHeight=()=>document.documentElement.style.setProperty('--nav-offset',Math.ceil(header.getBoundingClientRect().height)+'px');
  reportHeight();
  if (typeof ResizeObserver==='function') new ResizeObserver(reportHeight).observe(header);
  $('menu').onclick=()=>setMenu($('menu').getAttribute('aria-expanded')!=='true');
  $('find').onclick=openSearch;$('dismiss').onclick=()=>$('finder').close();
  $('query').oninput=searchAll;$('search-in').onchange=searchAll;
  $('share').onclick=async()=>{
    const url=shareURL();
    if(!url)return message('Only public pages have share links.');
    try {await navigator.clipboard.writeText(url);message('Public link copied');}
    catch {window.prompt('Copy this public link',url);}
  };
  for (const b of document.querySelectorAll('[data-level]')) b.onclick=()=>setEdition(b.dataset.level);
  addEventListener('hashchange',()=>{book.pendingChapter=null;void navigate();});
  addEventListener('popstate',()=>{
    const pending=book.pendingChapter;
    book.pendingChapter=null;
    const [area,key]=currentRoute();
    if(OWNER&&area==='owner'&&key!==state.owner?.id)void navigate(true);
    else if(area==='topic'&&pending?.topic===key&&pending.hash===location.hash)void navigate();
  });
  addEventListener('keydown',e=>{
    if (e.key==='Escape' && $('finder').open) {e.preventDefault();$('finder').close();return;}
    if (e.key==='Escape' && $('menu').getAttribute('aria-expanded')==='true') {setMenu(false);$('menu').focus();}
    if(e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.target.closest('input,select,textarea,[contenteditable]')){e.preventDefault();openSearch();}
    if (e.key==='Enter' && e.target===$('query')) $('results').querySelector('a,button')?.click();
  });
  addEventListener('click',e=>{
    const a=e.target.closest('a');
    if (!a||e.metaKey||e.altKey||e.shiftKey||e.ctrlKey) return;
    if ($('finder').open) $('finder').close();
    if (!a.getAttribute('href')?.startsWith('#')) return;
    const p=new URLSearchParams(a.hash.slice(1));
    const [area,topic]=currentRoute(),section=p.get('section');
    if(area==='topic'&&p.get('topic')===topic&&section&&sectionNode(section)) {
      e.preventDefault();
      const q=params();q.set('section',section);q.set('edition',book.level);topicControls(q,topic);
      const hash='#'+q.toString();
      book.pendingChapter=hash===location.hash||writeHistory('pushState',null,hash) ?
        null : {topic,section,hash:location.hash};
      gotoSection(section);return;
    }
    if(a.hash===location.hash) {e.preventDefault();if (p.has('file')) void route({reveal:true});else if(!p.has('topic'))void navigate(true);}
  });
}
async function start() {
  document.querySelector('a.skip').addEventListener('click',event=>{
    event.preventDefault();
    $('main').focus({preventScroll:true});
    $('main').scrollIntoView();
  });
  let level='student';try{level=localStorage.getItem('argus-reading')||level;}catch{}
  setEdition(params().get('edition')||level,false);
  $('refresh').disabled=true;
  const snapshot=loadSnapshot();
  const [registry,local]=await Promise.all([
    jsonFetch('notebook/registry.json').catch(()=>null),
    OWNER?jsonFetch('_library/index').catch(()=>null):null]);
  installRegistry(registry);
  initLibrary();
  book.libraryReady=startLibrary(snapshot);
  book.testsReady=readEvidence('notebook/data/tests.json').catch(()=>null).then(tests=>{
    if(tests?.ref===PIN){book.tests=tests.modules;book.studies=tests.studies;}
    if ($('finder').open) searchAll();
  });
  book.codeReady=readEvidence('notebook/data/code.json').catch(()=>null).then(index=>{
    if(index?.ref===PIN)book.code=index.files;
    if ($('finder').open) searchAll();
  });
  if(OWNER){
    $('owner-label').hidden=!local;$('owner-filter').hidden=!local;
    for(const record of local?.items||[])privateItems.set(record.id,record);
    preparePC();
    for(const scope of ['private','site']) for(const [id,handle] of Object.entries(local?.streams?.[scope]||{}))
      localMovies[scope].set(id,handle);
    if(!local) message('PC index unavailable. Public site files are still readable.');
    $('search-in').querySelector('[value="file"]').textContent='Files including this PC';
  }
  events();
  await navigate();
}
void start();
