'use strict';
// Dependency-free static viewer. GitHub is the source; this page cannot drive Argus.
const REPO = 'minesoil/Argus.vac-manual';
const BRANCH = 'main';
const OWNER = document.documentElement.hasAttribute('data-private-library');
const DEFAULT_REF = '08eda37a1e70f3d0b579f4c3f9f590029a504247';
const PIN = 'f540342e9166f810101a5b223c3ace24ba8f6955';
const CODE_REPO = 'minesoil/Argus_Vac_Main_Code';
const publicHome = 'https://minesoil.github.io/Argus.vac-manual/';
const normalPath = path => typeof path === 'string' && path.length > 0 && path.length < 1600 &&
  !/[\\\u0000-\u001f:]/.test(path) && path.split('/').every(part => part && part !== '.' && part !== '..' && part !== '.git');
const isRef = value => /^[a-f0-9]{40}$/.test(value);
const privateItems = new Map();
const localMovies = {site:new Map(), private:new Map()};
function localMovie(family,key) {
  const handle=OWNER && localMovies[family].get(key);
  if(handle && /^_media\/[A-Za-z0-9_-]{43}\.mp4$/.test(handle))return new URL(handle,document.baseURI).href;
  return '';
}
let listingGeneration = 0;
const API = `https://api.github.com/repos/${REPO}`;
const DEFAULT_FILE = 'robot_control/PROJECT-STATUS.md';
const CACHE_KEY = `argus-tree-v1:${REPO}:${BRANCH}`;
const MAX_TEXT = 1024 * 1024;
const $ = id => document.getElementById(id);
const SITE_NOTES = new Set([
  DEFAULT_FILE,
  'archive/README.md',
  'robot_control/INTEGRATION-HISTORY.md',
  'robot_control/LEARN.md',
  'robot_control/TIMELINE.md',
  'robot_control/navigation-v31/HANDOFF-HOME-2026-12-24.md',
  'robot_control/navigation-v36/RESULTS.md',
  'robot_control/navigation-v37/RESULTS.md',
  'robot_control/progress/2026-12-16-navigation.md',
  'robot_control/progress/2026-12-24-motion.md',
  'robot_control/progress/2026-12-28-passive-sensor-check.md'
]);
const SITE_MEDIA = new Set([
  'robot_control/navigation-v31/stop-study/Argus-Stop-1.mp4',
  'robot_control/navigation-v31/stop-study/Argus-Stop-2.mp4',
  'robot_control/navigation-v36/galley-comparison.svg',
  'robot_control/navigation-v36/replays/galley-b.mp4',
  'robot_control/navigation-v36/replays/office-a.mp4'
]);
// The bundled historical catalog predates these pages and videos.
const SITE_FILES = new Set([
  ...SITE_NOTES,
  ...SITE_MEDIA,
  'robot_control/V1-BUILD-PLAN.md',
  'robot_control/navigation-v2/IMPLEMENTATION-ROADMAP.md',
  'robot_control/navigation-v2/MISSION-CONTROL.md',
  'robot_control/navigation-v2/README.md',
  'robot_control/navigation-v2/RECOVERY-AND-SAFETY.md',
  'robot_control/navigation-v2/RESULTS.md',
  'robot_control/navigation-v2/SENSOR-INTEGRATION.md',
  'robot_control/navigation-v2/STATE-MACHINE.md',
  'robot_control/navigation-v2/SYSTEM-ARCHITECTURE.md',
  'robot_control/navigation-v2/TESTING-AND-VALIDATION.md',
  'robot_control/navigation-v2/replays/Argus-Delay.mp4',
  'robot_control/navigation-v2/replays/Argus-Pivot-Comparison.mp4',
  'robot_control/navigation-v2/replays/Argus-Recovery.mp4',
  'robot_control/navigation-v2/replays/Argus-Robustness.mp4',
  'robot_control/navigation-v2/replays/Argus-Route-Comparison.mp4',
  'robot_control/navigation-v2/replays/Argus-V2-Simulation.mp4',
  'robot_control/navigation-v3/RESULTS.md',
  'robot_control/navigation-v3/replays/comparison.mp4',
  'robot_control/navigation-v3/replays/hour.mp4',
  'robot_control/navigation-v3/replays/new-rooms.mp4',
  'robot_control/navigation-v31/RESULTS.md',
  'robot_control/navigation-v31/FLOOR-CHECK.md',
  'robot_control/navigation-v31/HANDOFF-V32.md',
  'robot_control/navigation-v31/replays/comparison.mp4',
  'robot_control/navigation-v31/replays/hour.mp4',
  'robot_control/navigation-v31/replays/new-rooms.mp4',
  'robot_control/progress/2026-11-14-c1-laptop-bench-test.md',
  'robot_control/progress/2026-11-22-wall-follow-demo.md',
  'robot_control/progress/2026-12-18-classroom.md',
  'robot_control/progress/2026-12-19-navigation-v2.md',
  'robot_control/progress/2026-12-20-v32.md',
  'robot_control/progress/2026-12-24-argus-direct.md'
]);
const state = {
  files: new Map(), repositoryPaths: new Set(), repositoryLoaded: false, ref: DEFAULT_REF,
  selected: '', selectedBound: null, text: '', local: false, filter: 'all', source: false,
  request: 0, ready: false, archive: Object.create(null), bundled: new Map(), reviewed: new Map(), aliases: new Map(), owner: null
};
const codeExtensions = new Set(['py','js','ts','cpp','c','h','ino','json','yaml','yml','cfg','conf','xml','html','css','ps1','sh','toml','example']);
const imageExtensions = new Set(['png','jpg','jpeg','gif','webp','avif']);
function ext(path) { return path.split('/').pop().split('.').pop().toLowerCase(); }
function fileKind(path) {
  if (['mp4','mp3','wav','m4a','ogg','webm','jpg','jpeg','png','gif','webp','avif'].includes(ext(path))) return 'media';
  if (['svg','shapr','stl','step','stp','obj','urdf','fzz','fz','fzzp','3mf','iam','ipt','dxf','kcl'].includes(ext(path))) return 'designs';
  if (['json','csv','jsonl','tsv','xlsx'].includes(ext(path))) return 'data';
  if (/(^|\/)(tests?|stubs)(\/|$)/i.test(path) || /(?:^|\/)(test_|.*_check\.)/.test(path)) return 'tests';
  if (['md','txt','rst','pdf','docx','pptx','xlsx'].includes(ext(path))) return 'docs';
  return codeExtensions.has(ext(path)) || path.endsWith('/argus') ? 'code' : 'other';
}
function encodedPath(path) { return path.split('/').map(encodeURIComponent).join('/'); }
function rawURL(path) { return rawPrefix() + encodedPath(path); }
function rawPrefix() { return `https://raw.githubusercontent.com/${REPO}/${state.ref}/`; }
function githubURL(path) { return `https://github.com/${REPO}/blob/${state.ref}/${encodedPath(path)}`; }
function siteURL(path) { return new URL(encodedPath(path), document.baseURI).href; }
function fileHash(path, section = '') {
  return '#file=' + encodeURIComponent(path) + (section ? '&section=' + encodeURIComponent(section) : '');
}
function validFolder(prefix) {
  return typeof prefix==='string' && prefix.endsWith('/') && normalPath(prefix.slice(0,-1)) &&
    [...state.files.keys()].some(p=>p.startsWith(prefix));
}
function reviewedFile(path) {
  // A lesson carries its own file identities. A missing or older catalog cannot replace them.
  const guide=state.reviewed.get(path);
  if (guide) return guide;
  const item=state.bundled.get(path);
  if(!isRef(item?.sha))return null;
  return path.startsWith('notebook/') || SITE_MEDIA.has(path) ? item : null;
}
function differsFromReview(path,bound=reviewedFile(path)) {
  return !!bound && state.repositoryPaths.has(path) && state.files.get(path)?.sha!==bound.sha;
}
async function verifyTextBlob(bytes,expected) {
  const data=new Uint8Array(bytes);
  const header=new TextEncoder().encode('blob '+data.length+'\0');
  const input=new Uint8Array(header.length+data.length);
  input.set(header);input.set(data,header.length);
  const hashed=new Uint8Array(await crypto.subtle.digest('SHA-1',input));
  return [...hashed].map(n=>n.toString(16).padStart(2,'0')).join('')===expected;
}
function prefersSiteCopy(path) {
  const reviewed=reviewedFile(path);
  if (!OWNER && ext(path)==='mp4' && reviewed && !state.bundled.has(path) && !SITE_MEDIA.has(path) &&
      state.repositoryPaths.has(path) && !differsFromReview(path,reviewed)) return false;
  return OWNER || !!reviewed || !state.repositoryPaths.has(path) ||
    (state.bundled.get(path)?.sha && state.bundled.get(path).sha === state.files.get(path)?.sha) ||
    (SITE_NOTES.has(path) || SITE_MEDIA.has(path)) && !state.files.get(path)?.sha;
}
function el(tag, text, className) { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; if (className) node.className = className; return node; }
function setNotice(student,engineering=student) {
  const box=$('notice');
  box.hidden=!student;
  if(student)twin(box,student,engineering);
  else {book.labels.delete(box);box.replaceChildren();}
}
const textDownloadOnly=path=>['html','htm','svg','xml','xhtml','mhtml','js','cjs','mjs','ps1','bat','cmd','py','sh'].includes(ext(path));
function fileError(student,engineering) {
  return Object.assign(new Error(student),{engineering});
}
function markdownLink(parent, label, target, isImage, path) {
  // Resolve relative paths against a fictitious origin. Only catalog entries can load bytes.
  if (!target || /[\u0000-\u001f\\]/.test(target) || target.startsWith('//')) return false;
  let url, key, section, internal;
  try {
    // The preserved deployment templates were written for the repository root.
    const fromRoot=['dashboard/REPOSITORY-README.md','handbook/code/dashboard/REPOSITORY-README.md'].includes(path);
    url = new URL(target, 'https://manual.invalid/' + (fromRoot?'':encodedPath(path)));
    if (url.username || url.password || url.port || url.protocol !== 'https:') return false;
    if (url.hostname === 'manual.invalid') {
      key = decodeURIComponent(url.pathname.slice(1));
      section = decodeURIComponent(url.hash.slice(1));
      if (!isImage && (key==='index.html'||!key) && url.hash.startsWith('#topic=')) {
        const target=new URLSearchParams(url.hash.slice(1)),topic=topicById(target.get('topic'));
        if (!topic) return false;
        const anchor=target.get('section');
        internal='#topic='+topic.id+(topic.sections.some(s=>s.id===anchor)?'&section='+anchor:'');
      } else if (!key && !isImage) internal='#home';
      else if (key.endsWith('/')&&!isImage&&validFolder(key)) {
        if (state.files.has(key+'README.md')) key+='README.md';
        else internal='#files&folder='+encodeURIComponent(key);
      } else if (!normalPath(key) || !state.files.has(key)) return false;
    } else if (!isImage && url.href===publicHome) internal='#home';
    else if (url.hostname !== 'github.com' ||
      !/^\/(?:minesoil|astra-openclaw)\/(?:Argus\.vac-manual|Argus_Vac_Main_Code)(?:\/|$)/i.test(url.pathname)) return false;
  } catch { return false; }
  if (isImage) {
    if (!key) return false;
    // Keep archived drawings reachable without loading them as image documents.
    if (['bmp','svg'].includes(ext(key)) && key !== 'robot_control/navigation-v36/galley-comparison.svg') {
      const a=el('a',label || key.split('/').pop(),'asset-source');
      a.href=fileHash(key);
      a.append(ext(key)==='svg' ? phrase(' · Read drawing code',' · Inspect SVG source','span') :
        phrase(' · Open image file',' · View bitmap details','span'));
      parent.append(a);
      return true;
    }
    if (!imageExtensions.has(ext(key)) && key !== 'robot_control/navigation-v36/galley-comparison.svg') return false;
    const img = el('img');
    img.alt = label; img.loading = 'lazy'; img.referrerPolicy = OWNER ? 'same-origin' : 'no-referrer';
    // Resolve the image under the same rule as its own file route.
    img.src = prefersSiteCopy(key) || ext(key)==='svg' ? siteURL(key) : rawURL(key);
    if (path==='archive/README.md') {
      // Reserve space for late images so the next link stays under the pointer.
      const full=el('a',undefined,'archive-image');
      full.href=fileHash(key);
      full.append(img,phrase('Open the full image','Inspect original image','span'));
      parent.append(full);
    } else parent.append(img);
  } else {
    const a = el('a', label);
    if (internal) a.href=internal;
    else if (key) a.href = fileHash(key, section);
    else { a.href = url.href; a.target = '_blank'; a.rel = 'noopener noreferrer'; }
    parent.append(a);
  }
  return true;
}
// Build markdown with DOM nodes; embedded HTML is displayed as text, never executed.
function inline(parent, text, path) {
  const pattern = /(`[^`]+`|\*\*[^*]+\*\*|!?\[[^\]]*\]\([^\s)]+\))/g;
  let start = 0;
  for (const match of text.matchAll(pattern)) {
    parent.append(document.createTextNode(text.slice(start, match.index)));
    const token = match[0];
    if (token.startsWith('`')) parent.append(el('code', token.slice(1,-1)));
    else if (token.startsWith('**')) parent.append(el('strong', token.slice(2,-2)));
    else {
      const parts = token.match(/^(!?)\[([^\]]*)\]\(([^)]+)\)$/);
      if (!markdownLink(parent, parts[2], parts[3], Boolean(parts[1]), path)) {
        parent.append(document.createTextNode(token));
      }
    }
    start = match.index + token.length;
  }
  parent.append(document.createTextNode(text.slice(start)));
}
function markdown(text, path) {
  const root = document.createDocumentFragment(), lines = text.replace(/\r/g,'').split('\n');
  const headingIds = new Set();
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    const fence = line.match(/^\s*(`{3,}|~{3,})/);
    if (fence) {
      const endFence = new RegExp(`^\\s*${fence[1][0]}{${fence[1].length},}\\s*$`);
      const code = []; i++;
      while (i < lines.length && !endFence.test(lines[i])) code.push(lines[i++]);
      i++; const pre = el('pre'); pre.append(el('code',code.join('\n'))); root.append(pre); continue;
    }
    const heading = line.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (heading) {
      const h = el('h' + heading[1].length);
      inline(h, heading[2], path);
      // A translated image action must not become part of a saved heading.
      const title=[...h.childNodes].filter(n=>!n.matches?.('.asset-source,.archive-image')).map(n=>n.textContent).join('');
      const slug = title.toLowerCase().replace(/[^\p{L}\p{N}_\- ]/gu, '').replace(/ /g, '-');
      let id = 'section-' + slug;
      for (let suffix = 1; headingIds.has(id); suffix++) id = `section-${slug}-${suffix}`;
      headingIds.add(id);
      h.id = id;
      h.tabIndex = -1;
      root.append(h);
      i++;
      continue;
    }
    if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)) { root.append(el('hr')); i++; continue; }
    if (line.includes('|') && i+1 < lines.length && /^\s*\|?\s*:?-{3,}/.test(lines[i+1])) {
      const table=el('table'), header=el('thead'), body=el('tbody');
      const row=(value,tag)=>{const tr=el('tr');value.trim().replace(/^\||\|$/g,'').split('|').forEach(v=>{const cell=el(tag);inline(cell,v.trim(),path);tr.append(cell);});return tr;};
      header.append(row(line,'th')); i+=2;
      while(i<lines.length && lines[i].includes('|') && lines[i].trim()) body.append(row(lines[i++],'td'));
      table.append(header,body);
      const scroll = el('div', undefined, 'table-scroll');
      scroll.append(table);
      root.append(scroll);
      continue;
    }
    if (/^\s*(?:[-*+] |\d+\. )/.test(line)) {
      const ordered=/^\s*\d+\./.test(line), list=el(ordered?'ol':'ul');
      while(i<lines.length && (ordered ? /^\s*\d+\. / : /^\s*[-*+] /).test(lines[i])) {const li=el('li');inline(li,lines[i++].replace(/^\s*(?:[-*+]|\d+\.)\s+/,''),path);list.append(li);}
      root.append(list);continue;
    }
    if (/^>\s?/.test(line)) { const quote=el('blockquote');inline(quote,line.replace(/^>\s?/,''),path);root.append(quote);i++;continue; }
    const p=el('p');inline(p,line,path);root.append(p);i++;
  }
  return root;
}
function codeView(text, highlight) {
  const pre=el('pre',undefined,'source-code'), code=el('code');
  if (!highlight) { code.textContent = text; pre.append(code); return pre; }
  const tokens=/(\/\/.*$|#.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b(?:def|class|import|from|return|if|else|elif|for|while|try|except|const|let|function|async|await|true|false|True|False|None|void|bool|int|include|struct|public)\b)/g;
  text.replace(/\r/g,'').split('\n').forEach(line=>{
    const node=el('span',undefined,'source-line');let start=0;
    if(highlight) for(const match of line.matchAll(tokens)) {node.append(document.createTextNode(line.slice(start,match.index)));node.append(el('span',match[0],match[0].startsWith('#')||match[0].startsWith('//')?'syntax-comment':/^['"]/.test(match[0])?'syntax-string':'syntax-keyword'));start=match.index+match[0].length;}
    node.append(document.createTextNode(line.slice(start)||'\u200b'));code.append(node);
  });pre.append(code);return pre;
}
function updateExplanation() {
  const path = state.selected;
  if (!path) return;
  const item = state.owner;
  const entry = state.archive[path];
  const family = item ? 'owner' : entry || path.startsWith('archive/') ? 'archive' : fileKind(path);
  const explanations = {
    owner: ['This copy stays on your computer. Review the source and date before using it to describe the robot.', 'This owner-only artifact is indexed locally. Its date and source determine whether it supports a build claim.'],
    archive: ['This is an older record. Check its date and compare it with later build notes before trusting wiring, software or test claims.', 'Historical evidence. Reconcile the dated source with subsequent hardware revisions and test scope before inferring installation or validation.'],
    tests: ['Find the inputs and the check that decides whether the result passes. A software check can pass by catching a failure.', 'Inspect the fixture, expected condition and assertion. A passing regression can reproduce an unsafe outcome.'],
    code: ['This source belongs to the manual or an older snapshot. Follow Code for the separate current project. The preview only shows text.', 'The manual contains historical snapshots and dashboard source. Use the pinned code reference for the current baseline. No source runs here.'],
    docs: ['Read the date and setup before comparing the result with another run. Source shows the exact original words.', 'Check the revision, apparatus and scope before comparing results. Source preserves the document text.'],
    designs: ['A drawing shows the intended shape or connections. Check the revision before comparing it with the assembled robot.', 'Design geometry and proposed connections require separate assembly, fit and continuity evidence.'],
    data: ['Compare rows only when they use the same units, setup and clock. An empty value can mean there was no reading.', 'Verify units, clock origin, sampling and missing-value semantics before comparing records.'],
    media: ['Use the caption and date to work out whether this shows a model or a real observation.', 'Use the source and capture date to distinguish a render from a physical observation.'],
    other: ['The library found this file by name. Its purpose still needs review.', 'Catalog metadata only. File-specific interpretation and review remain pending.']
  };
  $('file-explanation').textContent = say(...(explanations[family] || explanations.other));
  const origin = $('explanation-origin'); origin.replaceChildren();
  if (item) origin.textContent = [pcSource(item.sourceFamily),item.date,item.version,pcAccess(item)].filter(Boolean).join(' · ');
  else if (entry) {
    const aliases=state.aliases.get(path) || [entry];
    for (const rec of aliases) {
      origin.append(el('span', [rec.title,rec.source,rec.date?.slice(0,10),rec.status,rec.id,
        Object.keys(rec.redactions||{}).length ? 'Public copy with redactions' : ''].filter(Boolean).join(' · ')),el('br'));
    }
    if (entry.readable && entry.readable!==path && state.files.has(entry.readable)) {
      const link=el('a','Read the extracted text'); link.href=fileHash(entry.readable);origin.append(link);
    }
  } else origin.textContent = say('This note describes the file type. Read the original above for details.',
    'General context inferred from the file class. Use the original for evidence.');
  renderFileContext(path);
}

function setFiles(repositoryFiles) {
  const combined = new Map([...state.bundled,...state.reviewed]);
  for (const path of SITE_FILES) if (!combined.has(path)) combined.set(path,{path});
  state.repositoryPaths = new Set();
  for (const file of repositoryFiles) {
    if (!normalPath(file?.path)) continue;
    state.repositoryPaths.add(file.path);
    combined.set(file.path, file);
  }
  state.files = new Map([...combined].sort(([a], [b]) => a.localeCompare(b)));
}

function renderFiles() {
  const query = $('search').value.toLowerCase().trim();
  $('pc-tools').hidden=state.filter!=='owner';
  if (state.filter === 'owner') { renderOwnerRows(query); return; }
  const files = [...state.files.values()].filter(file => {
    const matchesFilter = state.filter === 'all' || (state.filter === 'archive'
      ? file.path.startsWith('archive/') : fileKind(file.path) === state.filter);
    if (!matchesFilter || !query) return matchesFilter;
    if (state.folder) return file.path.startsWith(state.folder);
    const aliases=state.aliases.get(file.path)||[];
    const guides=readingGuides(file.path);
    return matches([file.path,book.search[file.path],
      ...aliases.flatMap(r=>[r.title,r.source,r.date,r.original_name]),
      ...guides.flatMap(g=>[g.label,topicById(g.topic)?.title,topicById(g.topic)?.date,...(topicById(g.topic)?.tags||[])])],query);
  });
  $('file-count').textContent = `${files.length} / ${state.files.size}`;

  const tree = $('file-tree');
  tree.replaceChildren();
  const groups = new Map([['', tree]]);
  for (const file of files) {
    const parts = file.path.split('/');
    let prefix = '';
    for (const folder of parts.slice(0, -1)) {
      const parent = prefix;
      prefix += (prefix ? '/' : '') + folder;
      if (!groups.has(prefix)) {
        const details = el('details');
        details.open = Boolean(query) || state.selected.startsWith(prefix + '/') || parts.length < 3;
        details.append(el('summary', folder));
        groups.get(parent).append(details);
        groups.set(prefix, details);
      }
    }
    const selected = !state.owner && file.path === state.selected;
    const link = el('a', undefined, selected ? 'file-link selected' : 'file-link');
    link.href = fileHash(file.path);
    link.title = file.path;
    if (selected) link.setAttribute('aria-current', 'page');
    const icon = el('span', fileKind(file.path) === 'docs' ? '▤' : '◇', 'file-icon');
    icon.setAttribute('aria-hidden', 'true');
    link.append(icon, el('span', parts.at(-1)));
    groups.get(prefix).append(link);
  }
  if (!files.length) tree.append(el('p', 'No files match this search.', 'empty'));
}

function currentFileURL() {
  if (state.owner) return ownerURL(state.owner, 'download');
  return state.local ? siteURL(state.selected) : rawURL(state.selected);
}
function updateFileLinks() {
  const github=$('github-file'), raw=$('download');
  const valid=state.owner ? state.owner.canDownload : state.files.has(state.selected) && normalPath(state.selected);
  const bound=valid && !state.owner && state.selectedBound;
  const changed=!!bound && differsFromReview(state.selected,bound);
  const version=$('file-version');
  version.hidden=!bound;
  if (bound) {
    const date=state.reviewed.has(state.selected)?book.date:state.date;
    version.textContent='Reviewed file · '+date+' · '+bound.sha.slice(0,12)+(changed?' · Different GitHub version '+state.ref.slice(0,7):'');
    version.title='Git blob '+bound.sha;
  } else {version.replaceChildren();version.removeAttribute('title');}
  github.hidden = !!state.owner || !valid;
  raw.hidden = !valid;
  raw.removeAttribute('href'); github.removeAttribute('href');
  if (!valid) return;
  if (!state.owner) {
    const bundledUpdate=state.selected.startsWith('notebook/') ||
      ['catalog.json','dashboard.js','index.html','dashboard-replays.test.cjs'].includes(state.selected);
    const ref=state.repositoryPaths.has(state.selected) ? state.ref : bundledUpdate ? BRANCH : DEFAULT_REF;
    github.href = 'https://github.com/'+REPO+'/blob/'+ref+'/'+encodedPath(state.selected);
    github.textContent = changed ? 'Compare GitHub ↗' : ref===BRANCH ? 'Latest on GitHub ↗' : 'GitHub ↗';
  }
  if (bound && !state.ready && bound.size<=MAX_TEXT) {raw.hidden=true;return;}
  const active = textDownloadOnly(state.selected);
  if ((active || state.objectURL) && !state.owner) {
    if (!state.ready || !state.objectURL) { raw.hidden=true; return; }
    // Save the bytes we actually read and verified. The URL could change on the next request.
    raw.href=state.objectURL;
    raw.download=state.selected.split('/').pop()+(active?'.txt':'');
    raw.textContent=active?'Download text':'Raw file ↓';
  } else {
    raw.href = currentFileURL(); raw.download = ''; raw.textContent='Raw file ↓';
  }
}
// Search only the displayed text. No query or passage is stored or sent.
const fileFind={hits:[],current:0,marked:null,limit:5000};
function clearMatch(){
  globalThis.CSS?.highlights?.delete('argus-match');
  const selection=getSelection();
  if (fileFind.marked && selection?.rangeCount && selection.getRangeAt(0)===fileFind.marked)selection.removeAllRanges();
  fileFind.marked=null;
}
function endFileFind(hide=true){
  clearMatch();
  fileFind.hits=[];fileFind.current=0;
  $('file-query').value='';$('file-matches').textContent='';
  $('file-find-bar').hidden=true;$('find-in-file').setAttribute('aria-expanded','false');
  if(hide)$('find-in-file').hidden=true;
}
function revealMatch(direction=0){
  clearMatch();
  const total=fileFind.hits.length;
  for(const name of ['prev-match','next-match'])$(name).disabled=!total;
  if(!total){
    $('file-matches').textContent=$('file-query').value?'No matches':'';
    return;
  }
  fileFind.current=(fileFind.current+direction+total)%total;
  $('file-matches').textContent=(fileFind.current+1)+' / '+total+(fileFind.truncated?'+':'');
  const [n,start,length]=fileFind.hits[fileFind.current];
  if(!n.isConnected)return;
  const range=new Range();
  range.setStart(n,start);range.setEnd(n,start+length);
  if(globalThis.CSS?.highlights && typeof Highlight==='function'){
    CSS.highlights.set('argus-match',new Highlight(range));
  }else{
    const selection=getSelection();
    if(selection){selection.removeAllRanges();selection.addRange(range);fileFind.marked=range;}
  }
  for(let el=n.parentElement;el&&el!==$('viewer');el=el.parentElement){
    if(el.scrollHeight<=el.clientHeight && el.scrollWidth<=el.clientWidth)continue;
    const rect=range.getBoundingClientRect(),area=el.getBoundingClientRect();
    if(rect.top<area.top||rect.bottom>area.bottom)el.scrollTop+=rect.top-area.top-el.clientHeight*.32;
    if(rect.left<area.left||rect.right>area.right)el.scrollLeft+=rect.left-area.left-16;
  }
  const rect=range.getBoundingClientRect();
  const offset=document.querySelector('.topbar').getBoundingClientRect().height+$('file-find-bar').offsetHeight+15;
  if(rect.top<offset||rect.bottom>innerHeight-18)scrollBy(0,rect.top-offset-(innerHeight-offset)*.24);
}
function findWithinFile(index=0){
  const input=$('file-query').value;
  fileFind.truncated=false;
  fileFind.hits=[];fileFind.current=0;
  if(input) {
    const literal=new RegExp(input.replace(/[.*+?^$()|[\]\\]/g,'\\$&'),'giu');
    const walker=document.createTreeWalker($('file-content'),NodeFilter.SHOW_TEXT);
    let n;
    fragments: while((n=walker.nextNode())) {
      for(const match of n.data.matchAll(literal)){
        if(fileFind.hits.length===fileFind.limit){fileFind.truncated=true;break fragments;}
        fileFind.hits.push([n,match.index,match[0].length]);
      }
    }
  }
  fileFind.current=Math.min(index,Math.max(0,fileFind.hits.length-1));
  revealMatch();
}
function setupFileFind(){
  const toggle=$('find-in-file'),input=$('file-query'),bar=$('file-find-bar');
  const close=()=>{endFileFind(false);toggle.focus({preventScroll:true});};
  toggle.onclick=()=>{
    if(!bar.hidden){close();return;}
    toggle.setAttribute('aria-expanded','true');bar.hidden=false;
    findWithinFile();input.focus();
  };
  input.oninput=()=>findWithinFile();
  bar.onkeydown=e=>{
    if(e.key==='Escape'){e.preventDefault();close();}
    if(e.key==='Enter'&&e.target===input){e.preventDefault();revealMatch(e.shiftKey?-1:1);}
  };
  $('prev-match').onclick=()=>revealMatch(-1);
  $('next-match').onclick=()=>revealMatch(1);
  $('end-find').onclick=close;
}
function renderContent(match=0) {
  drawContents();
  $('find-in-file').hidden=!state.text;
  if (!$('file-find-bar').hidden) findWithinFile(match);
}
function refreshReaderLinks() {
  updateFileLinks();
  if (ext(state.selected)!=='md' || state.source) return;
  // Discovery can add relative links. Keep the same occurrence of a repeated link,
  // heading or scrolling region while replacing the formatted document.
  const area=$('file-content'), active=document.activeElement;
  const peers=()=>[...area.querySelectorAll('a[href],[tabindex]')].filter(n=>
    n.tagName===active.tagName && n.id===active.id && n.getAttribute('href')===active.getAttribute('href'));
  const index=area.contains(active)?peers().indexOf(active):-1;
  const regions=()=>[area,...area.querySelectorAll('pre,.table-scroll')];
  const positions=regions().map(n=>[n.scrollLeft,n.scrollTop]);
  renderContent(fileFind.current);
  if ($('file-find-bar').hidden) regions().forEach((n,i)=>{
    if (positions[i]) [n.scrollLeft,n.scrollTop]=positions[i];
  });
  if (index>=0) peers()[index]?.focus({preventScroll:true});
}
function drawContents() {
  const area = $('file-content');
  const type = ext(state.selected);
  area.replaceChildren();

  if (state.owner) { renderPrivateContents(area); return; }
  if (imageExtensions.has(type) && !state.source) {
    const img = el('img');
    img.src = currentFileURL();
    img.alt = state.selected;
    img.onerror = () => {
      if (area.contains(img)) setNotice('Image could not be loaded. Try the Raw file link.',
        'Image decoding or retrieval failed. Use Raw file to inspect the original.');
    };
    area.append(img);
  } else if (imageExtensions.has(type)) {
    area.append(phrase('Use Raw file to save the original image.','Raw file returns the original image bytes.','p','empty'));
  } else if (type === 'mp4') {
    const video = el('video');
    video.controls = true;
    video.preload = 'none';
    video.playsInline = true;
    video.setAttribute('aria-label', $('file-name').textContent);
    video.onerror = () => {
      if (!area.contains(video)) return;
      if (!state.local && (SITE_FILES.has(state.selected) || state.bundled.has(state.selected) || reviewedFile(state.selected))) {
        state.local = true;
        $('file-meta').textContent = 'MP4 · Site copy';
        updateFileLinks();
        video.src = currentFileURL();
        return;
      }
      setNotice('Video playback unavailable. Use Raw file to download this replay.',
        'The browser could not play this replay. Use Raw file to check the original MP4.');
    };
    video.src = localMovie('site',state.selected)||currentFileURL();
    area.append(video);
    mediaChapters(video, state.selected);
  } else if (['mp3', 'm4a', 'wav', 'ogg'].includes(type)) {
    const audio = el('audio');
    audio.controls = true;
    audio.preload = 'none';
    audio.src = currentFileURL();
    area.append(audio);
  } else if (type === 'pdf' && !OWNER) {
    const frame = el('iframe');
    frame.title = 'PDF preview';
    frame.src = currentFileURL();
    frame.setAttribute('sandbox', '');
    area.append(frame, phrase('If this PDF stays blank, use Raw file to save it.',
      'If the sandboxed PDF preview fails, download the document with Raw file.'));
  } else if (!state.text && !['md', 'txt'].includes(type)) {
    area.append(phrase('Use Raw file to save this type of file.','No inline preview is available for this format. Use Raw file.','p','empty'));
    const record = state.archive[state.selected];
    if (record?.readable) {
      const link = el('a', 'Read the extracted text →');
      link.href = fileHash(record.readable);
      area.append(link);
    }
  } else if (type === 'md' && !state.source) {
    area.append(markdown(state.text, state.selected));
  } else {
    area.append(codeView(state.text, !state.source && fileKind(state.selected) === 'code'));
  }
  area.querySelectorAll('pre,.table-scroll').forEach(node => {
    node.tabIndex = 0; node.setAttribute('role','region');
    node.setAttribute('aria-label',node.matches('pre')?'Source text':'Data table');
  });
}

async function readText(path, preferLocal, bound=reviewedFile(path)) {
  for (const local of OWNER ? [true] : [preferLocal, !preferLocal]) {
    if (!local && (!state.repositoryPaths.has(path) || differsFromReview(path,bound))) continue;
    if (local && !bound && !state.bundled.has(path) && !SITE_FILES.has(path)) continue;
    try {
      const response = await fetch(local ? siteURL(path) : rawURL(path), {
        cache:'no-store', credentials:'omit',redirect:'error',signal:timeoutSignal(12000)
      });
      if (!response.ok) continue;
      if (local && ext(path) !== 'html' && response.headers.get('content-type')?.includes('text/html')) continue;
      const bytes=await response.arrayBuffer();
      if (bytes.byteLength>MAX_TEXT) throw Error('Over 1 MB');
      if (bound && !await verifyTextBlob(bytes,bound.sha)) continue;
      return { text: new TextDecoder('utf-8', {ignoreBOM:true, fatal:true}).decode(bytes), local, bytes };
    } catch {
      // Try the other copy if the server or connection is unavailable.
    }
  }
  if (bound) throw fileError('The reviewed file is unavailable or has changed. Refresh the notebook before using it as evidence.',
    'No text copy matched the reviewed Git blob. Reload the notebook to check the snapshot and source revision.');
  throw fileError('The preview could not be downloaded. Try Refresh or open the manual in GitHub.',
    'No readable copy at the selected revision or in the site snapshot. Refresh the listing or open the GitHub source.');
}

async function openFile(path) {
  const request = ++state.request;
  state.movieLocation=null;
  endFileFind();
  // A newer catalog may arrive while this request is still in flight. A change of
  // identity must start a fresh read, never relabel bytes from the earlier request.
  const bound = state.selectedBound = reviewedFile(path);
  const file = bound || state.files.get(path);
  const type = ext(path);
  const area = $('file-content');
  state.owner = null;
  $('preview-tab').disabled=false;
  state.selected = path;
  $('chapters').replaceChildren();
  $('file-evidence').replaceChildren();
  if (state.objectURL) { URL.revokeObjectURL(state.objectURL); state.objectURL=''; }
  state.text = '';
  state.ready = false;
  state.local = prefersSiteCopy(path);

  renderFiles();
  $('file-name').textContent = path.split('/').pop();
  $('breadcrumb').textContent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : 'Repository root';
  $('file-meta').textContent = 'Loading…';
  $('copy').disabled = true;
  updateFileLinks();
  updateExplanation();
  area.setAttribute('aria-busy', 'true');
  area.replaceChildren(el('p', 'Loading file…', 'empty'));
  setNotice('');

  try {
    if (!file && !state.repositoryLoaded) {
      $('file-meta').textContent='Checking the file list…';
      area.replaceChildren(phrase('This file is missing from the saved list. Checking for new files…',
        'Path absent from the local snapshot. Waiting for the repository listing…','p','empty'));
      return;
    }
    if (!file) throw fileError('This path is unavailable. Choose a file from the browser.',
      'This path is unavailable in the loaded tree and site snapshot. Check the spelling and revision.');
    if (imageExtensions.has(type) || ['pdf','mp4','mp3','m4a','wav','ogg','pptx','docx','xlsx','stl','step','stp','shapr','fzz','fz','fzpz','iam','ipt','tflite','pgm','dae','ico','bmp'].includes(type)) {
      const size = file.size ? ` · ${Math.ceil(file.size / 1024)} KB` : '';
      $('file-meta').textContent = type.toUpperCase() + size + (state.local ? ' · Site copy' : '');
    } else {
      if (file.size > MAX_TEXT) {
        if (textDownloadOnly(path)) throw fileError(
          'This file is larger than the 1 MB preview limit. Use GitHub to read its source.',
          'The file exceeds the 1 MB text limit. The reader skips active downloads and links to the GitHub source.');
        throw fileError('This file is larger than the 1 MB preview limit. Open it in GitHub or use Raw file.',
          'The file exceeds the 1 MB text limit. Inspect the GitHub source or download the original with Raw file.');
      }
      const { text, local, bytes } = await readText(path, state.local, bound);
      if (request !== state.request) return;
      if (text.length > MAX_TEXT || text.includes('\u0000')) {
        if(textDownloadOnly(path)) throw fileError('This file cannot open as plain text. Check its source on GitHub.',
          'Text decoding failed. The active file has no direct download. Inspect its source on GitHub.');
        throw fileError('Text preview is unavailable. You can save the original with Raw file.',
          'The source could not be displayed as text. Use Raw file for the original bytes.');
      }
      if (bound || textDownloadOnly(path)) {
        state.objectURL=URL.createObjectURL(new Blob([bytes],{type:'text/plain;charset=utf-8'}));
      }
      state.text = text;
      state.local = local;
      $('copy').disabled = false;
      updateFileLinks();
      const label = local ? 'Site copy' : state.ref.slice(0, 7);
      const size = Math.max(1, Math.ceil((local ? new Blob([text]).size : file.size || text.length) / 1024));
      $('file-meta').textContent = `${type.toUpperCase()} · ${text.split('\n').length} lines · ${size} KB · ${label}`;
    }
    state.ready = true;
    updateFileLinks();
    renderContent();
  } catch (error) {
    if (request !== state.request) return;
    setNotice(error.message,error.engineering);
    if (bound && file.size<=MAX_TEXT) {
      $('download').hidden=true;$('download').removeAttribute('href');
    }
    $('copy').disabled=true;
    area.replaceChildren(el('p', 'Preview unavailable.', 'empty'));
    $('file-meta').textContent = 'Preview unavailable';
  } finally {
    if (request === state.request) area.setAttribute('aria-busy', 'false');
  }
}

function setFileList(open) {
  const toggle = $('file-list-toggle');
  toggle.closest('.sidebar').toggleAttribute('data-tree-open', open);
  toggle.setAttribute('aria-expanded', String(open));
  toggle.textContent = open ? 'Hide file list' : 'Show file list';
}

async function route({ reveal = false, reload = false } = {}) {
  const hash=location.hash;
  const params=new URLSearchParams(hash.slice(1));
  const bookmark=hash.split('&')[0];
  if (!params.has('file') && !['#files','#library','#viewer'].includes(bookmark)) return;
  const file=params.get('file') || (bookmark==='#viewer'?DEFAULT_FILE:null);
  const path=file||DEFAULT_FILE, section=params.get('section');
  const folder=!file && params.get('folder');
  if(validFolder(folder)) {
    state.folder=folder;
    $('search').value=folder;
    document.querySelector('[data-filter="all"]').click();
  } else if(!file && state.folder) {
    state.folder='';$('search').value='';renderFiles();
  }
  const requestedSource=!section && params.get('view')==='source';
  if (state.source!==requestedSource) setSource(requestedSource,!state.owner && state.selected===path);
  if (reveal && file) {
    setFileList(false);
    $('viewer').focus({preventScroll:true});
    $('viewer').scrollIntoView();
  }
  const identityChanged=state.selectedBound?.sha!==reviewedFile(path)?.sha;
  if (reload || state.owner || !state.ready || state.selected!==path || identityChanged) await openFile(path);
  else if(reveal && file && state.movieLocation)state.movieLocation(params.get('t'));
  const [area,key]=currentRoute();
  if (section && area==='files' && (key||DEFAULT_FILE)===path &&
      new URLSearchParams(location.hash.slice(1)).get('section')===section && state.selected===path && state.ready) {
    const heading=$('section-'+section);
    if (heading) {heading.focus({preventScroll:true});heading.scrollIntoView();}
    else setNotice('This heading has moved. The full file is open.','No exact section ID in this revision. Showing the document.');
  }
}
function timeoutSignal(ms) {
  const controller = new AbortController();
  setTimeout(()=>controller.abort(),ms);
  return controller.signal;
}

async function jsonFetch(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, { signal: controller.signal, cache: 'no-store', credentials:'omit', redirect:'error' });
    if (!response.ok) throw Error(`Could not load the listing (HTTP ${response.status}).`);
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

async function loadArchive(generation) {
  for (const url of OWNER || !state.repositoryPaths.has('archive/manifest.json')
    ? ['archive/manifest.json'] : [rawURL('archive/manifest.json'),'archive/manifest.json']) {
    try {
      const manifest = await jsonFetch(url);
      if (generation!==listingGeneration) return;
      const records=Object.create(null), aliases=new Map();
      for (const r of manifest.records) {
        for (const key of new Set([r.path,r.readable])) {
          if (!key || !state.files.has(key)) continue;
          if (!records[key]) records[key]=r;
          if (!aliases.has(key)) aliases.set(key,[]);
          aliases.get(key).push(r);
        }
      }
      state.archive=records;state.aliases=aliases;
      if (state.selected.startsWith('archive/') && !state.owner) updateExplanation();
      if ($('search').value.trim()) renderFiles();
      if ($('finder').open) searchAll();
      return;
    } catch { /* Use the dated site manifest if the matching one is unavailable. */ }
  }
}
async function loadSnapshot() {
  try {
    const bundle = await jsonFetch('catalog.json');
    state.bundled = new Map(bundle.files.filter(r=>normalPath(r.path)).map(r=>[r.path,r]));
    state.date=bundle.date||'2026-12-28';
  } catch { state.date=''; }
}
function snapshotLabel() {
  return state.date ? (OWNER?'Local edition':'Site snapshot')+' · '+state.date :
    book.date ? 'Guided files · '+book.date : 'Partial listing · catalog unavailable';
}
async function startLibrary(snapshot) {
  // Lessons are independent. Give an old file bookmark a short window for the full tree.
  const brief=()=>new Promise(resolve=>setTimeout(resolve,200));
  const ready=await Promise.race([snapshot.then(()=>true),brief()]);
  setFiles([]);
  renderFiles();
  if (!ready) void snapshot.then(()=>{
    if (!state.date) return;
    setFiles([...state.repositoryPaths].map(path=>state.files.get(path)));
    renderFiles();
    if ($('finder').open) searchAll();
    if (state.repositoryLoaded && !state.repositoryPaths.size) $('sync-label').textContent=snapshotLabel();
    if (state.libraryStarted && !$('files').hidden && currentRoute()[0]==='files') {
      const path=currentRoute()[1]||DEFAULT_FILE;
      if (state.selected!==path || state.selectedBound?.sha!==reviewedFile(path)?.sha ||
          !state.ready && $('file-content').getAttribute('aria-busy')!=='true') void route();
      else if (state.ready && !state.owner) refreshReaderLinks();
    }
  });
  await Promise.race([loadRepository(),brief()]);
  state.libraryStarted=true;
}
async function loadRepository({reload=false}={}) {
  const generation=++listingGeneration;
  $('refresh').disabled=true;
  $('sync-label').textContent=OWNER?'Local edition':'Checking the manual revision…';
  let data,source='GitHub';
  const valid=d=>isRef(d?.ref)&&Array.isArray(d.files)&&d.files.every(r=>normalPath(r?.path));
  try {
    if (OWNER) throw Error('Private edition');
    const branch=await jsonFetch(API+'/branches/'+BRANCH);
    if (!isRef(branch.commit?.sha)) throw Error('Bad reference');
    const tree=await jsonFetch(API+'/git/trees/'+branch.commit.sha+'?recursive=1');
    if (tree.truncated) throw Error('Partial tree');
    data={ref:branch.commit.sha,files:tree.tree.filter(f=>f.type==='blob'&&f.mode!=='120000')
      .map(({path,size,sha})=>({path,size,sha})),savedAt:Date.now()};
    if (!valid(data)) throw Error('Invalid listing');
    try { localStorage.setItem(CACHE_KEY,JSON.stringify(data)); } catch {}
  } catch {
    data=null;
    if (!OWNER) try {data=JSON.parse(localStorage.getItem(CACHE_KEY));} catch {}
    if (valid(data) && Number.isFinite(data.savedAt) && data.savedAt>0 && data.savedAt<=Date.now()) {
      source='Cached listing · '+new Date(data.savedAt).toISOString().slice(0,10);
    } else {
      source=snapshotLabel();
      data={ref:DEFAULT_REF,files:[]};
    }
  }
  if (generation!==listingGeneration) return;
  state.ref=data.ref;
  state.repositoryLoaded=true;
  setFiles(data.files);
  $('sync-label').textContent=source+(data.files.length?' · '+data.ref.slice(0,7):'');
  $('refresh').disabled=false;
  renderFiles();
  if ($('finder').open) searchAll();
  if (state.libraryStarted && !$('files').hidden && !state.owner && currentRoute()[0]==='files') {
    const path=currentRoute()[1]||DEFAULT_FILE;
    if (state.ready && !reload && state.selected===path && state.selectedBound?.sha===reviewedFile(path)?.sha)
      refreshReaderLinks();
    else void route({reload});
  }
  void loadArchive(generation);
}

function setSource(source,redraw=true) {
  state.source = source;
  for (const [button, active] of [[$('preview-tab'), !source], [$('source-tab'), source]]) {
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  if (redraw && state.ready) renderContent();
}
function chooseSource(source) {
  if (state.owner) return;
  if (source) setParams({view:'source',section:null});
  else setParams({view:null});
  setSource(source);
}

function filterFiles(name) {
  state.filter=name;
  for (const filter of document.querySelectorAll('[data-filter]')) {
    const active=filter.dataset.filter===name;
    filter.classList.toggle('active',active);
    filter.setAttribute('aria-pressed',String(active));
  }
  setFileList(true);
  renderFiles();
}

function initLibrary() {
  setupFileFind();
  $('search').addEventListener('input', () => {
    if (state.folder) {state.folder='';setParams({folder:null});}
    if ($('search').value.trim()) setFileList(true);
    renderFiles();
  });
  const filters = document.querySelectorAll('[data-filter]');
  filters.forEach(button => button.addEventListener('click', () => {
    const name=button.dataset.filter;
    if (name==='owner') {
      if (OWNER && !button.hidden) openPC();
      return;
    }
    const fromPC=OWNER && ['owner','pc'].includes(currentRoute()[0]);
    if (fromPC) $('search').value='';
    filterFiles(name);
    if (fromPC) location.hash='files';
  }));
  $('file-list-toggle').addEventListener('click', event => {
    setFileList(event.currentTarget.getAttribute('aria-expanded') === 'false');
  });
  $('preview-tab').addEventListener('click', () => chooseSource(false));
  $('source-tab').addEventListener('click', () => chooseSource(true));
  $('copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(state.text);
      $('copy').textContent = 'Copied';
      setTimeout(() => { $('copy').textContent = 'Copy'; }, 1500);
    } catch {
      setNotice('Copy is unavailable in this browser. Select the text in Source instead.',
        'Clipboard access failed. Copy the displayed source manually.');
    }
  });
  $('refresh').addEventListener('click', () => loadRepository({ reload: true }));
  setFiles([]);
}
