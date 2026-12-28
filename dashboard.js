'use strict';
// Dependency-free static viewer. GitHub is the source; this page cannot drive Argus.
const REPO = 'minesoil/Argus.vac-manual';
const BRANCH = 'main';
const API = `https://api.github.com/repos/${REPO}`;
const DEFAULT_FILE = 'robot_control/PROJECT-STATUS.md';
const CACHE_KEY = `argus-tree-v1:${REPO}:${BRANCH}`;
const MAX_TEXT = 1024 * 1024;
const $ = id => document.getElementById(id);
const SITE_NOTES = new Set([
  DEFAULT_FILE,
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
  files: new Map(), repositoryPaths: new Set(), repositoryLoaded: false, ref: BRANCH,
  selected: '', text: '', local: false, filter: 'all', source: false,
  request: 0, ready: false, archive: {}
};
const codeExtensions = new Set(['py','js','ts','cpp','c','h','ino','json','yaml','yml','cfg','conf','xml','html','css','ps1','sh','toml','example']);
const imageExtensions = new Set(['png','jpg','jpeg','gif','webp','svg','avif']);
function ext(path) { return path.split('/').pop().split('.').pop().toLowerCase(); }
function fileKind(path) {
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
function prefersSiteCopy(path) {
  return SITE_NOTES.has(path) || SITE_MEDIA.has(path) ||
    (SITE_FILES.has(path) && !state.repositoryPaths.has(path));
}
function el(tag, text, className) { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; if (className) node.className = className; return node; }
function setNotice(message) { $('notice').textContent = message; $('notice').hidden = !message; }
function safeURL(value, path) {
  try {
    if (/^[a-z][a-z\d+.-]*:/i.test(value) && !/^https?:/i.test(value)) return null;
    const url = new URL(value, rawURL(path));
    return ['https:', 'http:'].includes(url.protocol) ? url : null;
  } catch { return null; }
}
function markdownLink(parent, label, target, isImage, path) {
  const url = safeURL(target, path);
  if (!url) return false;

  let repositoryPath, section;
  try {
    if (url.href.startsWith(rawPrefix())) {
      const rawPath = new URL(rawPrefix()).pathname;
      repositoryPath = decodeURIComponent(url.pathname.slice(rawPath.length));
      section = decodeURIComponent(url.hash.slice(1));
    }
  } catch { return false; }

  if (isImage) {
    const img = el('img');
    img.alt = label;
    img.loading = 'lazy';
    if (state.local && repositoryPath && !url.hash) {
      img.onerror = () => { img.onerror = null; img.src = url.href; };
      img.src = siteURL(repositoryPath);
    } else img.src = url.href;
    parent.append(img);
  } else {
    const a = el('a', label);
    if (repositoryPath && state.files.has(repositoryPath)) {
      a.href = fileHash(repositoryPath, section);
    } else {
      a.href = url.href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    }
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
      const slug = h.textContent.toLowerCase().replace(/[^\p{L}\p{N}_\- ]/gu, '').replace(/ /g, '-');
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
  const tokens=/(\/\/.*$|#.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b(?:def|class|import|from|return|if|else|elif|for|while|try|except|const|let|function|async|await|true|false|True|False|None|void|bool|int|include|struct|public)\b)/g;
  text.replace(/\r/g,'').split('\n').forEach(line=>{
    const node=el('span',undefined,'source-line');let start=0;
    if(highlight) for(const match of line.matchAll(tokens)) {node.append(document.createTextNode(line.slice(start,match.index)));node.append(el('span',match[0],match[0].startsWith('#')||match[0].startsWith('//')?'syntax-comment':/^['"]/.test(match[0])?'syntax-string':'syntax-keyword'));start=match.index+match[0].length;}
    node.append(document.createTextNode(line.slice(start)||'\u200b'));code.append(node);
  });pre.append(code);return pre;
}
const explanations = {
  '00_CURRENT_STATE.md': 'Dated installation and physical-test checkpoint. This separates code being installed from a real obstacle-stop result.',
  '01_HOW_IT_WORKS.md': 'Follow a phone command or camera warning through Pi, ESP32, Mega and motor drivers, with the actual UART wiring.',
  '02_LINUX_AND_VSCODE.md': 'SSH, Linux accounts, folders, services and localhost explained using this Pi setup.',
  '03_PI_SETUP.md': 'Ordered reconstruction of the Pi installation. Historical commands are kept in a separate ledger; missing original setup history is labeled.',
  '04_FIRMWARE.md': 'Build instructions and provenance for the current ESP32 source and recovered Mega references.',
  '05_CODE_TOUR.md': 'A reading order for the code, with each file connected to its job in the robot.',
  '06_CHECKS_AND_FIRST_TESTS.md': 'Offline software checks and separate future hardware commissioning steps, with recorded results.',
  '07_ROS_2_WITH_ARGUS.md': 'ROS concepts connected to the actual optional Humble adapter. Current camera drive uses Python/UART outside ROS.',
  '08_KEEPING_RECORDS.md': 'How to update maintained source, regenerate the teaching snapshot and keep test evidence beside changes.',
  'RECORDED_PI_COMMANDS.md': 'Selected commands recovered from saved setup sessions, with evidence references and private values omitted. This is not a script to run all at once.',
  'FIRMWARE_PROVENANCE.md': 'Source hashes, tool versions, pin assignments and the unresolved identity of the running Mega firmware.',
  'ManualGuard.h': 'The ESP32 assisted-mode stop latch, forward bounds and independent camera-guard expiry. Clear reports never resume driving.',
  'obstacles.py': 'Calibrated floor-appearance comparison and a local annotated preview. It does not measure distance or directly command motors.',
  'manual_guard.py': 'Checks frame freshness and reports clear, blocked or fault over the single serial owner using a scoped token and increasing sequence.',
  'LEARN.md': 'A starting route through the Argus code, with a small offline exercise.',
  'TIMELINE.md': 'The dated build record, including hardware checks and simulator experiments.',
  'PROJECT-STATUS.md': 'Recorded hardware results, deployment status and open questions.',
  '2026-12-16-navigation.md': 'Two powered corner trials, the difference between simulated and measured clearance, and a proposed approach to room coverage.',
  'PHONE-START-DESIGN.md': 'How a phone request reaches the Pi follower, how Stop invalidates it, and which installation and hardware checks still need to happen.',
  'PI-ESP32-WIRING.md': 'The GPIO serial connection between the Pi and ESP32. This keeps control on the robot while USB supplies power. Follow the documented pin numbers and power-off steps.',
  'START-HERE.md': 'The beginner entry point for using the Orange Pi project. It explains the terminal commands and separates simulated checks from physical robot use.',
  'follow.py': 'The camera tape-following controller. It uses fresh camera frames to choose wheel speeds, requests an explicit drive session, and stops its own session when the tape or camera becomes unreliable.',
  'usb_bridge.py': 'The Pi service that owns the ESP32 serial connection. It exposes a local control interface and claims phone Start requests before launching a bounded follower process.',
  'serial_control.py': 'The serial protocol client. It frames requests and matches replies so the Pi can send state, arm, drive and stop operations through one shared link.',
  'line_preview.py': 'Camera freshness checks and tape interpretation. A healthy video frame and a usable tape path are separate requirements; a missing or ambiguous path must not become a forward command.',
  'core.py': 'The range-based obstacle controller, separate from the tape demo. Its decisions depend on fresh, adequate scan coverage. Passing its software tests does not prove that the broken LiDAR is working.',
  'simulate.py': 'A lightweight simulated world for exercising controller behavior without installing a full robot simulator. These results describe the model, not physical clearance on Argus.',
  'esp32_wifi_controlcam_auto.ino': 'ESP32 firmware: phone control page, manual and automatic drive ownership, UART communication and watchdogs. Real Wi-Fi settings belong in a private config.h. Flashing requires the hardware commissioning steps.',
  'PhoneStart.h': 'One-use phone Start requests. Epochs and random request tokens prevent an old, duplicated or delayed Start from bypassing Stop or taking over a newer session.',
  'DriveControl.h': 'Drive ownership and command expiry. This is where manual/automatic sessions, bounds and the command lease are enforced.',
  'ControlPacketParser.h': 'Packet validation for the control link. Malformed or incomplete input must not turn into a wheel command.',
  'config.h.example': 'A public template for local Wi-Fi settings. Copy it to config.h privately; never commit real passwords or compiled images containing them.'
};
function explain(path) {
  if(path.startsWith('archive/')) {
    const record=state.archive[path];
    if(record) return [`Historical record from ${record.source}. ${record.date?'Source date: '+record.date.slice(0,10)+'. ':''}${record.status}. ${record.redactions&&Object.keys(record.redactions).length?'This public copy has privacy redactions. ':''}Older wiring, AI answers and simulator reports must be checked against the current build notes.`, `Archive record ${record.id}. Original title: ${record.title}`];
    return ['The project archive contains older conversations, notes, images, designs and reports. Its index records sources, dates, aliases and omissions. Older plans and AI answers do not establish what is installed or tested on Argus today.', 'See archive/README.md for collection limits and source groups.'];
  }
  const name=path.split('/').pop();
  if(explanations[name]) return [explanations[name], 'Project-maintained explanation.'];
  if(fileKind(path)==='tests') return ['A software test or test fixture. It checks behavior without proving physical robot performance. Read the cases and assertions to see exactly what is covered.', 'Explanation inferred from the file’s test directory or name.'];
  if(path.includes('/reports/')) return ['A dated verification report or recorded test output. Check its date and environment before treating the result as current physical evidence.', 'Explanation inferred from the reports directory.'];
  if(/\.(yaml|yml|cfg|conf|json|toml)$/.test(path)) return ['Configuration or structured data consumed by the project. Inspect the values and their matching code before changing hardware behavior.', 'Explanation inferred from the file type.'];
  if(fileKind(path)==='docs') return ['Project documentation. The rendered view makes the text easier to read; the source view shows the exact committed file. Its date and stated scope determine whether it describes plans or verified results.', 'General explanation for a new documentation file; add a specific entry in dashboard.js when needed.'];
  return ['A repository file available in its original form. Its folder and source provide context. This dashboard has no reviewed, file-specific explanation for it yet.', 'New files appear automatically; this fallback avoids inventing their purpose.'];
}
function updateExplanation() {
  const [explanation, origin] = explain(state.selected);
  $('file-explanation').textContent = explanation;
  $('explanation-origin').textContent = origin;
}

function setFiles(repositoryFiles) {
  const combined = new Map(repositoryFiles.map(file => [file.path, file]));
  state.repositoryPaths = new Set(combined.keys());
  for (const path of SITE_FILES) {
    if (!combined.has(path)) combined.set(path, { path });
  }
  state.files = new Map([...combined].sort(([a], [b]) => a.localeCompare(b)));
}

function renderFiles() {
  const query = $('search').value.toLowerCase().trim();
  const files = [...state.files.values()].filter(file => {
    const matchesFilter = state.filter === 'all' || (state.filter === 'archive'
      ? file.path.startsWith('archive/') : fileKind(file.path) === state.filter);
    const label = file.path + ' ' + (state.archive[file.path]?.title || '');
    return matchesFilter && label.toLowerCase().includes(query);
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
    const selected = file.path === state.selected;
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
  return state.local ? siteURL(state.selected) : rawURL(state.selected);
}

function updateFileLinks() {
  const github = $('github-file');
  const hasRemoteFile = state.repositoryPaths.has(state.selected);
  github.href = hasRemoteFile ? githubURL(state.selected) : `https://github.com/${REPO}`;
  github.textContent = hasRemoteFile ? 'Open in GitHub ↗' : 'Manual on GitHub ↗';
  $('download').href = currentFileURL();
}

function renderContent() {
  const area = $('file-content');
  const type = ext(state.selected);
  area.replaceChildren();

  if (imageExtensions.has(type) && !state.source) {
    const img = el('img');
    img.src = currentFileURL();
    img.alt = state.selected;
    img.onerror = () => {
      if (area.contains(img)) setNotice('Image could not be loaded. Try the Raw file link.');
    };
    area.append(img);
  } else if (imageExtensions.has(type)) {
    area.append(el('p', 'Image source is available through Raw file.', 'empty'));
  } else if (type === 'mp4') {
    const video = el('video');
    video.controls = true;
    video.preload = 'none';
    video.playsInline = true;
    video.setAttribute('aria-label', $('file-name').textContent);
    video.onerror = () => {
      if (!area.contains(video)) return;
      if (!state.local && SITE_FILES.has(state.selected)) {
        state.local = true;
        $('file-meta').textContent = 'MP4 · Site copy';
        updateFileLinks();
        video.src = currentFileURL();
        return;
      }
      setNotice('Video playback unavailable. Use Raw file to download this replay.');
    };
    video.src = currentFileURL();
    area.append(video);
  } else if (['mp3', 'm4a', 'wav', 'ogg'].includes(type)) {
    const audio = el('audio');
    audio.controls = true;
    audio.preload = 'none';
    audio.src = currentFileURL();
    area.append(audio);
  } else if (type === 'pdf') {
    const frame = el('iframe');
    frame.title = 'PDF preview';
    frame.src = currentFileURL();
    frame.setAttribute('sandbox', '');
    area.append(frame, el('p', 'If your browser cannot display the PDF, use Raw file.'));
  } else if (!state.text && !['md', 'txt'].includes(type)) {
    area.append(el('p', 'Use Raw file to download this format.', 'empty'));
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
}

async function readText(path, preferLocal) {
  for (const local of [preferLocal, !preferLocal]) {
    try {
      const response = await fetch(local ? siteURL(path) : rawURL(path), {
        cache: local ? 'no-cache' : 'default'
      });
      if (!response.ok) continue;
      if (local && ext(path) !== 'html' && response.headers.get('content-type')?.includes('text/html')) continue;
      return { text: await response.text(), local };
    } catch {
      // Try the other copy if the server or connection is unavailable.
    }
  }
  throw Error('The preview could not be downloaded. Try Refresh or open the manual in GitHub.');
}

async function openFile(path) {
  const request = ++state.request;
  const file = state.files.get(path);
  const type = ext(path);
  const area = $('file-content');
  state.selected = path;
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
    if (!file) throw Error('This path is unavailable. Choose a file from the browser.');
    if (imageExtensions.has(type) || ['pdf','mp4','mp3','m4a','wav','ogg','pptx','docx','xlsx','stl','step','stp','shapr','fzz','fz','fzpz','iam','ipt','tflite','pgm','dae','ico'].includes(type)) {
      const size = file.size ? ` · ${Math.ceil(file.size / 1024)} KB` : '';
      $('file-meta').textContent = type.toUpperCase() + size + (state.local ? ' · Site copy' : '');
    } else {
      if (file.size > MAX_TEXT) throw Error('This file is larger than the 1 MB preview limit. Open it in GitHub or use Raw file.');
      const { text, local } = await readText(path, state.local);
      if (request !== state.request) return;
      if (text.length > MAX_TEXT || text.includes('\u0000')) {
        throw Error('This format is available as a raw download. Text preview is unavailable.');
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
    renderContent();
  } catch (error) {
    if (request !== state.request) return;
    setNotice(error.message);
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

async function route({ initial = false, reveal = false, reload = false } = {}) {
  const hash = location.hash;
  const params = new URLSearchParams(hash.slice(1));
  const file = params.get('file');
  if (hash && !file && !initial) return;
  const path = file || DEFAULT_FILE;
  const section = params.get('section');
  if (section && state.source) setSource(false);

  let loading;
  if (state.repositoryLoaded || SITE_NOTES.has(path) || SITE_MEDIA.has(path)) {
    if (reload || !state.ready || state.selected !== path) loading = openFile(path);
  }
  if (file && reveal) {
    setFileList(false);
    $('viewer').focus({ preventScroll: true });
    $('viewer').scrollIntoView();
  }

  await loading;
  if (section && location.hash === hash && state.selected === path && state.ready) {
    const heading = $('section-' + section);
    if (heading) {
      heading.focus({ preventScroll: true });
      heading.scrollIntoView();
    }
  }
}

async function jsonFetch(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, { signal: controller.signal, cache: 'no-cache' });
    if (!response.ok) throw Error(`Could not load the listing (HTTP ${response.status}).`);
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

async function loadArchive() {
  if (!state.repositoryPaths.has('archive/manifest.json')) return;
  const ref = state.ref;
  try {
    const manifest = await jsonFetch(rawURL('archive/manifest.json'));
    if (state.ref !== ref) return;
    const archive = {};
    for (const record of manifest.records) {
      if (record.path && !archive[record.path]) archive[record.path] = record;
      if (record.readable && !archive[record.readable]) archive[record.readable] = record;
    }
    state.archive = archive;
    if (state.selected.startsWith('archive/')) {
      updateExplanation();
      if (state.ready) renderContent();
    }
    if ($('search').value.trim()) renderFiles();
  } catch {
    // Site links and archive files remain browseable without archive metadata.
  }
}

async function loadRepository({ reload = false } = {}) {
  $('refresh').disabled = true;
  $('sync-label').textContent = 'Checking latest commit…';
  let source = 'GitHub';
  let data;
  try {
    const branch = await jsonFetch(`${API}/branches/${BRANCH}`);
    const tree = await jsonFetch(`${API}/git/trees/${branch.commit.sha}?recursive=1`);
    if (tree.truncated) throw Error('Repository exceeds the recursive listing limit');
    data = {
      ref: branch.commit.sha,
      files: tree.tree.filter(file => file.type === 'blob').map(({ path, size }) => ({ path, size })),
      savedAt: Date.now()
    };
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch { /* Storage can be disabled. */ }
  } catch {
    try { data = JSON.parse(localStorage.getItem(CACHE_KEY)); } catch { /* No cache. */ }
    if (data && Array.isArray(data.files) && typeof data.ref === 'string') {
      source = 'Cached listing';
    } else {
      try {
        data = await jsonFetch('catalog.json');
        source = 'Bundled snapshot';
      } catch {
        data = { files: [], ref: BRANCH };
        source = 'Site files';
      }
    }
  }

  state.ref = data.ref;
  state.repositoryLoaded = true;
  state.archive = {};
  setFiles(data.files);
  $('sync-label').textContent = source === 'Site files' ? source : `${source} · ${state.ref.slice(0, 7)}`;
  $('refresh').disabled = false;
  renderFiles();

  if (!reload && state.ready && state.local && (SITE_NOTES.has(state.selected) || SITE_MEDIA.has(state.selected))) {
    updateFileLinks();
    // Refresh guide links using the completed listing without restarting open media.
    if (SITE_NOTES.has(state.selected)) renderContent();
    void route({ initial: true });
  } else {
    void route({ initial: true, reload: true });
  }
  void loadArchive();
}

function setSource(source) {
  state.source = source;
  for (const [button, active] of [[$('preview-tab'), !source], [$('source-tab'), source]]) {
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  if (state.ready) renderContent();
}

function init() {
  $('search').addEventListener('input', () => {
    if ($('search').value.trim()) setFileList(true);
    renderFiles();
  });
  const filters = document.querySelectorAll('[data-filter]');
  filters.forEach(button => button.addEventListener('click', () => {
    state.filter = button.dataset.filter;
    filters.forEach(filter => {
      filter.classList.toggle('active', filter === button);
      filter.setAttribute('aria-pressed', String(filter === button));
    });
    setFileList(true);
    renderFiles();
  }));
  $('file-list-toggle').addEventListener('click', event => {
    setFileList(event.currentTarget.getAttribute('aria-expanded') === 'false');
  });
  $('preview-tab').addEventListener('click', () => setSource(false));
  $('source-tab').addEventListener('click', () => setSource(true));
  $('copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(state.text);
      $('copy').textContent = 'Copied';
      setTimeout(() => { $('copy').textContent = 'Copy'; }, 1500);
    } catch {
      setNotice('Copy is unavailable in this browser. Use Source or Raw file.');
    }
  });
  $('refresh').addEventListener('click', () => loadRepository({ reload: true }));
  addEventListener('hashchange', () => { void route({ reveal: true }); });
  addEventListener('click', event => {
    const link = event.target.closest('a[href^="#file="]');
    if (link?.hash === location.hash && !(event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)) {
      event.preventDefault();
      void route({ reveal: true });
    }
  });
  addEventListener('keydown', event => {
    if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey &&
        !document.activeElement.closest('input, textarea, [contenteditable="true"]')) {
      event.preventDefault();
      $('search').focus();
    }
  });

  setFiles([]);
  renderFiles();
  void route({ initial: true, reveal: true });
  void loadRepository();
}

if (typeof document !== 'undefined') init();
