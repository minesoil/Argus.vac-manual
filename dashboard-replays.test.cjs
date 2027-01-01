// Run from the manual root with Node.js, Playwright and Chromium available.
// ARGUS_TEST_CHROMIUM can point to an existing Chrome or Edge executable.
// Every request is intercepted so the tests never access GitHub.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
// The migrated reader shares these audited local modules across each original fixture.
const release = JSON.parse(fs.readFileSync('notebook/registry.json','utf8'));
const evidence = new Map(release.evidence.map(file => [file.path,file]));
const readerAssets = ['notebook/app.js', 'notebook/labs.js', 'notebook/book.css',
  'notebook/registry.json', 'notebook/data/tests.json', 'notebook/data/code.json'];

async function openBrowser(t, options) {
  const executablePath = process.env.ARGUS_TEST_CHROMIUM;
  const browser = await chromium.launch(executablePath ? { executablePath } : {});
  t.after(() => browser.close());
  const page = await browser.newPage(options);
  page.setDefaultTimeout(10000);
  return page;
}

async function checkReviewedDownload(page, path) {
  const link = page.locator('#download');
  assert.match(await link.getAttribute('href'), /^blob:/);
  const [file] = await Promise.all([page.waitForEvent('download'), link.click()]);
  assert.equal(await file.failure(), null);
  assert.equal(file.suggestedFilename(), path.split('/').at(-1));
  assert.ok(fs.readFileSync(await file.path()).equals(fs.readFileSync(path)));
  await file.delete();
}

async function decodeFrame(video) {
  await video.evaluate(async element => {
    if (!element.controls) throw Error('Missing playback controls');
    await element.play();
    await new Promise(resolve => element.requestVideoFrameCallback(resolve));
    element.pause();
  });
}

for (const [version, expected] of [['v2', 6], ['v3', 3], ['v31', 3], ['v36', 2]]) {
  for (const published of [true, false]) {
    test(`Navigation ${version} replay gallery (${published ? 'GitHub listing' : 'bundled snapshot'})`,
      { timeout: 90000 }, t => checkGallery(t, version, expected, published));
  }
}

async function checkGallery(t, version, expected, published) {
  const page = await openBrowser(t);
  const dir = `robot_control/navigation-${version}/`;
  const report = dir + 'RESULTS.md';
  const files = [report, ...fs.readdirSync(dir + 'replays')
    .filter(name => name.endsWith('.mp4')).map(name => dir + 'replays/' + name)];
  const tree = files.map(path => ({ path, type: 'blob', size: fs.statSync(path).size, sha: evidence.get(path)?.sha }));
  const large = { path: 'large.txt', type: 'blob', size: 1500000 };
  tree.push(large);
  const sha = 'a'.repeat(40);
  const raw = 'https://raw.githubusercontent.com/minesoil/Argus.vac-manual/' + sha + '/';
  const site = 'https://manual.test/Argus.vac-manual/';
  const fromGitHub = published && version !== 'v36';
  await page.route('**/*', route => {
    const url = route.request().url();
    if (published && url.includes('/branches/')) return route.fulfill({ json: { commit: { sha } } });
    if (published && url.includes('/git/trees/')) return route.fulfill({ json: { tree } });
    if (published && url.startsWith(raw) && files.includes(url.slice(raw.length))) {
      return route.fulfill({ path: url.slice(raw.length), headers: { 'Access-Control-Allow-Origin': '*' } });
    }
    if (url === site + 'catalog.json') return route.fulfill({ json: { ref: sha, files: [large] } });
    if (url.startsWith(site)) {
      const path = url.slice(site.length) || 'index.html';
      if (fs.existsSync(path)) return route.fulfill({ path });
    }
    return route.abort();
  });

  await page.goto(site + '#file=' + encodeURIComponent(report));
  const links = page.locator('#file-content a[href$=".mp4"]');
  const video = page.locator('video');
  await links.first().waitFor();
  assert.equal(await links.count(), expected);
  const played = new Set();
  for (const link of await links.all()) {
    const href = await link.getAttribute('href');
    await link.click();
    await video.waitFor();
    const src = (fromGitHub ? raw : site) + decodeURIComponent(href.slice('#file='.length));
    assert.equal(await video.getAttribute('src'), src);
    assert.equal(await page.locator('#download').getAttribute('href'), src);
    await decodeFrame(video);
    played.add(src);
    await page.goBack();
    await links.first().waitFor();
  }
  assert.equal(played.size, expected);

  await page.goto(site + await links.first().getAttribute('href'));
  await page.reload();
  await video.waitFor();
  if (fromGitHub) {
    await video.dispatchEvent('error');
    assert.ok((await video.getAttribute('src')).startsWith(site));
  }
  await video.dispatchEvent('error');
  assert.match(await page.locator('#notice').innerText(), /Raw file/);
  await page.goto(site + '#file=large.txt');
  await page.getByText('Preview unavailable.').waitFor();
  assert.match(await page.locator('#notice').innerText(), /1 MB/);
}

test('Mobile guide links and source work in a branch preview', { timeout: 40000 }, async t => {
  const page = await openBrowser(t, { viewport: { width: 390, height: 844 } });
  const site = 'https://manual.test/preview/';
  const learn = 'robot_control/LEARN.md';
  const timeline = 'robot_control/TIMELINE.md';
  const results = 'robot_control/navigation-v36/RESULTS.md';
  const archive = 'archive/README.md';
  const diagram = 'robot_control/navigation-v36/galley-comparison.svg';
  const strings = new Map([
    [learn, '# Learning Argus\n\n[Simulation history](TIMELINE.md#simulations)'],
    [timeline, '# Timeline\n\n## Simulations\n\n[Compare runs](navigation-v36/RESULTS.md)'],
    [results, '# Navigation V3.6\n\n48 of 48 timer finishes.'],
    [archive, '# Archive record']
  ]);
  const sha = 'b'.repeat(40);
  let waitForGuide;
  let guideRequested;

  await page.route('**/*', route => {
    const url = route.request().url();
    if (url.includes('/branches/')) return route.fulfill({ json: { commit: { sha } } });
    if (url.includes('/git/trees/')) return route.fulfill({ json: { tree: [{ path: archive, type: 'blob' }] } });
    if (!url.startsWith(site)) return route.abort();
    const path = url.slice(site.length) || 'index.html';
    // This fixture exercises live edits to uncited files. It has no reviewed
    // lesson for the four synthetic documents. Reviewed files have separate drift checks.
    if (path === 'notebook/registry.json') {
      const fixture = structuredClone(release);
      for (const name of strings.keys()) delete fixture.guides[name];
      fixture.evidence = fixture.evidence.filter(file => !strings.has(file.path));
      return route.fulfill({ json: fixture });
    }
    if (path === learn && waitForGuide) {
      guideRequested();
      return waitForGuide.then(() => route.fulfill({ body: '# Stale guide', contentType: 'text/plain' }));
    }
    if (strings.has(path)) return route.fulfill({ body: strings.get(path), contentType: 'text/plain' });
    if (['index.html', 'dashboard.css', 'dashboard.js', diagram, ...readerAssets].includes(path)) return route.fulfill({ path });
    return route.abort();
  });

  await page.goto(site);
  assert.equal(await page.locator('.hero-kicker').innerText(), 'ARGUS BUILD NOTEBOOK');
  const fullSize = page.getByRole('link', { name: 'Open the full-size Galley B route comparison' });
  await fullSize.click();
  await page.waitForURL(site + diagram);
  assert.equal(await page.locator('svg').count(), 1);
  await page.goBack();

  await page.getByRole('link', { name: 'Start coding' }).click();
  await page.getByRole('heading', { name: 'Learning Argus' }).waitFor();
  assert.equal(await page.locator('#download').getAttribute('href'), site + learn);
  assert.match(await page.locator('#file-meta').innerText(), /Site copy/);
  assert.equal(await page.locator('#viewer').evaluate(node => node === document.activeElement), true);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);

  await page.getByRole('button', { name: 'Source', exact: true }).click();
  assert.match(await page.locator('.source-code').innerText(), /TIMELINE\.md#simulations/);
  strings.set(learn, '# Learning Argus\n\nRefreshed guide.\n\n[Simulation history](TIMELINE.md#simulations)');
  await page.getByRole('button', { name: 'Refresh' }).click();
  await page.locator('.source-code').getByText('Refreshed guide.').waitFor();
  await page.getByRole('button', { name: 'Formatted', exact: true }).click();
  await page.getByRole('link', { name: 'Simulation history' }).click();
  await page.locator('#section-simulations:focus').waitFor();
  assert.equal(new URLSearchParams(new URL(page.url()).hash.slice(1)).get('file'), timeline);

  await page.getByRole('link', { name: 'Compare runs' }).last().click();
  await page.getByRole('heading', { name: 'Navigation V3.6', exact: true }).waitFor();
  await page.getByRole('link', { name: 'Files & archive' }).click();
  await page.getByRole('button', { name: 'Show file list' }).click();
  await page.getByRole('searchbox').fill('timeline.md');
  await page.locator('#file-tree').getByRole('link', { name: 'TIMELINE.md' }).click();
  await page.getByRole('heading', { name: 'Simulations' }).waitFor();
  assert.equal(await page.locator('#file-list-toggle').getAttribute('aria-expanded'), 'false');

  await page.getByRole('link', { name: 'Old chats, notes & images' }).click();
  await page.getByRole('heading', { name: 'Archive record' }).waitFor();
  assert.match(await page.locator('#github-file').getAttribute('href'), /archive\/README\.md$/);

  await page.getByRole('link', { name: 'Start coding' }).click();
  await page.getByRole('heading', { name: 'Learning Argus' }).waitFor();
  let releaseGuide;
  waitForGuide = new Promise(resolve => { releaseGuide = resolve; });
  const requested = new Promise(resolve => { guideRequested = resolve; });
  await page.getByRole('button', { name: 'Refresh' }).click();
  await requested;
  await page.getByRole('link', { name: 'Timeline', exact: true }).click();
  await page.getByRole('heading', { name: 'Simulations' }).waitFor();
  const response = page.waitForResponse(site + learn);
  releaseGuide();
  await (await response).finished();
  assert.equal(await page.locator('#file-name').innerText(), 'TIMELINE.md');
  assert.equal(await page.locator('#download').getAttribute('href'), site + timeline);
});

test('An unavailable published replay decodes from its bundled copy', { timeout: 40000 }, async t => {
  const page = await openBrowser(t);
  const site = 'https://manual.test/offline/';
  const replay = 'robot_control/navigation-v3/replays/comparison.mp4';
  const sha = 'c'.repeat(40);
  const raw = `https://raw.githubusercontent.com/minesoil/Argus.vac-manual/${sha}/${replay}`;
  let rawRequests = 0;
  await page.route('**/*', route => {
    const url = route.request().url();
    if (url.includes('/branches/')) return route.fulfill({ json: { commit: { sha } } });
    if (url.includes('/git/trees/')) return route.fulfill({ json: { tree: [{ ...evidence.get(replay), type: 'blob' }] } });
    if (url === raw) {
      rawRequests++;
      return route.abort();
    }
    if (!url.startsWith(site)) return route.abort();
    const path = url.slice(site.length) || 'index.html';
    if (['index.html', 'dashboard.css', 'dashboard.js', replay, ...readerAssets].includes(path)) return route.fulfill({ path });
    return route.abort();
  });

  await page.goto(site + '#file=' + encodeURIComponent(replay));
  const video = page.locator('video');
  await video.waitFor();
  assert.equal(await video.getAttribute('src'), raw);
  await video.evaluate(element => element.play().catch(() => {}));
  await page.waitForFunction(source => document.querySelector('video')?.src === source, site + replay);
  await decodeFrame(video);
  assert.equal(await page.locator('#download').getAttribute('href'), site + replay);
  assert.equal(await page.locator('#file-meta').innerText(), 'MP4 · Site copy');
  assert.equal(rawRequests, 1);
  await video.dispatchEvent('error');
  assert.match(await page.locator('#notice').innerText(), /Raw file/);
  assert.equal(await video.getAttribute('src'), site + replay);
});

test('The bundled learning guide and timeline open without GitHub', { timeout: 40000 }, async t => {
  const page = await openBrowser(t, { viewport: { width: 320, height: 680 } });
  const site = 'https://manual.test/snapshot/';
  const learn = 'robot_control/LEARN.md';
  const timeline = 'robot_control/TIMELINE.md';
  const bench = 'robot_control/progress/2026-11-14-c1-laptop-bench-test.md';
  const demo = 'robot_control/progress/2026-11-22-wall-follow-demo.md';
  const files = ['index.html', 'dashboard.css', 'dashboard.js', learn, timeline, bench, demo, ...readerAssets];
  await page.route('**/*', route => {
    const url = route.request().url();
    if (!url.startsWith(site)) return route.abort();
    const path = url.slice(site.length) || 'index.html';
    if (files.includes(path)) return route.fulfill({ path });
    return route.abort();
  });

  await page.goto(site + '#file=' + encodeURIComponent(learn));
  for (const [path, link] of [[learn], [timeline, 'Timeline'], [bench, '14 November'], [demo, '22 November']]) {
    if (link) {
      if (path === demo) await page.goBack();
      await page.getByRole('link', { name: link, exact: true }).click();
    }
    await page.getByRole('heading', { name: path.split('/').at(-1), exact: true }).waitFor();
    await page.locator('#file-content[aria-busy="false"] h1').waitFor();
    await checkReviewedDownload(page, path);
    assert.match(await page.locator('#file-meta').innerText(), /Site copy/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  }
});

const homeHandoff = 'robot_control/navigation-v31/HANDOFF-HOME-2026-12-24.md';
const stopReplays = ['Argus-Stop-1.mp4', 'Argus-Stop-2.mp4']
  .map(name => 'robot_control/navigation-v31/stop-study/' + name);

test('The bundled home handoff, stop replays, motion record and reliability guide open offline',
  { timeout: 40000 }, async t => {
    const page = await openBrowser(t, { viewport: { width: 320, height: 680 } });
    const site = 'https://manual.test/handoff/';
    const motion = 'robot_control/progress/2026-12-24-motion.md';
    const reliability = 'robot_control/navigation-v37/RESULTS.md';
    const history = 'robot_control/INTEGRATION-HISTORY.md';
    const projectGoal = 'robot_control/V1-BUILD-PLAN.md';
    const passive = 'robot_control/progress/2026-12-28-passive-sensor-check.md';
    const files = ['index.html', 'dashboard.css', 'dashboard.js', homeHandoff, ...stopReplays,
      motion, reliability, history, projectGoal, passive, ...readerAssets];
    await page.route('**/*', route => {
      const url = route.request().url();
      if (!url.startsWith(site)) return route.abort();
      const path = url.slice(site.length) || 'index.html';
      if (files.includes(path)) return route.fulfill({ path });
      return route.abort();
    });

    await page.goto(site);
    assert.equal(await page.locator('.snapshot time').getAttribute('datetime'), '2026-12-27');
    assert.equal(await page.locator('.trace time').getAttribute('datetime'), '2026-12-26');
    assert.equal(await page.getByRole('heading', { name: 'V3.7 simulation results' }).count(), 1);
    assert.deepEqual(await page.locator('.snapshot dt').allTextContents(),
      ['Five-minute timer finishes', 'Mean floor traversed', 'Prolonged spins']);
    assert.deepEqual(await page.locator('.snapshot dd').allTextContents(), ['48/48', '23.65%', '3']);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);

    const passiveLink = page.getByRole('link', { name: 'Passive sensor check', exact: true });
    assert.equal(await passiveLink.isVisible(), true);
    assert.equal(await passiveLink.getAttribute('href'), '#file=' + encodeURIComponent(passive));
    await passiveLink.click();
    await page.getByRole('heading', { name: '28 December 2026 · Passive sensor check' }).waitFor();
    await checkReviewedDownload(page, passive);
    assert.match(await page.locator('#file-content pre code').first().innerText(),
      /\.venv\/bin\/python -IB check-5f64daa0\.pyz --cert \.\.\/manual33\/private\/server\.crt/);
    assert.match(await page.getByRole('link', { name: 'pinned passive check code guide' }).getAttribute('href'),
      /\/blob\/9ca4726f355903b4997981197f5f77c5af740ac7\/.*\/PASSIVE-CHECKS\.md$/);
    assert.match(await page.getByRole('link', { name: 'pinned registration experiment' }).getAttribute('href'),
      /\/blob\/ff3bd1a4b99c30e30fb5af193a2278a7bc2bfcf2\/.*\/2026-12-28-registration\/README\.md$/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    await page.getByRole('link', { name: 'earlier Pi field record' }).click();
    await page.getByRole('heading', { name: 'What changed overnight' }).waitFor();
    await checkReviewedDownload(page, reliability);

    await page.getByRole('link', { name: 'V3.7 reliability checks' }).click();
    await page.getByRole('heading', { name: 'RESULTS.md', exact: true }).waitFor();
    await page.locator('#file-content[aria-busy="false"] h1').waitFor();
    await checkReviewedDownload(page, reliability);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);

    await page.getByRole('link', { name: 'Original pull requests', exact: true }).click();
    await page.getByRole('heading', { name: 'INTEGRATION-HISTORY.md', exact: true }).waitFor();
    await page.locator('#file-content[aria-busy="false"] h1').waitFor();
    const comparisons = page.locator('#file-content a[href*="/compare/"]');
    assert.equal(await comparisons.count(), 10);
    for (const url of await comparisons.evaluateAll(links => links.map(link => link.href))) {
      assert.match(url, /\/compare\/[0-9a-f]{40}\.\.\.[0-9a-f]{40}$/);
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);

    const handoff = page.getByRole('link', { name: '24 Dec home handoff' });
    assert.equal(await handoff.getAttribute('href'), '#file=' + encodeURIComponent(homeHandoff));
    await handoff.click();
    const handoffHeading = page.getByRole('heading', { name: 'HANDOFF-HOME-2026-12-24.md', exact: true });
    await handoffHeading.waitFor();
    const commands = page.locator('#file-content pre code').first();
    assert.match(await commands.innerText(), /git status -sb\ngit fetch/);
    await checkReviewedDownload(page, homeHandoff);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);

    const video = page.locator('video');
    for (const replay of stopReplays) {
      const hash = '#file=' + encodeURIComponent(replay);
      await page.locator(`#file-content a[href="${hash}"]`).click();
      await video.waitFor();
      assert.equal(await video.getAttribute('src'), site + replay);
      assert.equal(await page.locator('#download').getAttribute('href'), site + replay);
      await decodeFrame(video);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
      await page.goBack();
      await handoffHeading.waitFor();
    }
    await page.getByRole('link', { name: 'project goal' }).click();
    await page.getByRole('heading', { name: 'V1-BUILD-PLAN.md', exact: true }).waitFor();
    await page.locator('#file-content[aria-busy="false"] h1').waitFor();
    await checkReviewedDownload(page, projectGoal);
    await page.goBack();
    await handoffHeading.waitFor();
    await page.getByRole('link', { name: 'motion and braking evidence' }).click();
    await page.getByRole('heading', { name: /Motion and stopping evidence, 24 December 2026/ }).waitFor();
    await checkReviewedDownload(page, motion);
  });

test('A late GitHub main listing preserves the active bundled replay', { timeout: 40000 }, async t => {
  const page = await openBrowser(t);
  const site = 'https://manual.test/late-listing/';
  const replay = stopReplays[0];
  const sha = 'd'.repeat(40);
  let releaseTree;
  const pendingTree = new Promise(resolve => { releaseTree = resolve; });
  await page.route('**/*', route => {
    const url = route.request().url();
    if (url.includes('/branches/main')) return route.fulfill({ json: { commit: { sha } } });
    if (url.includes('/git/trees/')) {
      return pendingTree.then(() => route.fulfill({ json: { tree: [{ path: replay, type: 'blob' }] } }));
    }
    if (!url.startsWith(site)) return route.abort();
    const path = url.slice(site.length) || 'index.html';
    if (['index.html', 'dashboard.css', 'dashboard.js', replay, ...readerAssets].includes(path)) return route.fulfill({ path });
    return route.abort();
  });
  await page.goto(site + '#file=' + encodeURIComponent(replay));
  const video = page.locator('video');
  await decodeFrame(video);
  const playingFile = await video.elementHandle();
  const position = await playingFile.evaluate(async element => {
    const seeked = new Promise(resolve => element.addEventListener('seeked', resolve, { once: true }));
    element.currentTime = .5;
    await seeked;
    return element.currentTime;
  });
  releaseTree();
  await page.getByText('GitHub · ddddddd', { exact: true }).waitFor();
  assert.equal(await playingFile.evaluate(element => document.querySelector('video') === element), true);
  assert.equal(await video.evaluate(element => element.currentTime), position);
  assert.equal(await video.getAttribute('src'), site + replay);
  assert.equal(await page.locator('#download').getAttribute('href'), site + replay);
  assert.equal(await page.locator('#github-file').getAttribute('href'),
    `https://github.com/minesoil/Argus.vac-manual/blob/${sha}/${replay}`);
});
