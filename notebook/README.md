# Argus Vac dashboard

The [published notebook](https://minesoil.github.io/Argus.vac-manual/) opens at the manual root. The [two reading levels](../index.html#topic=updating) use one page, one set of figures and the same controls. [Original source](../index.html#topic=code-reference) lives in the separate [code repository](https://github.com/minesoil/Argus_Vac_Main_Code/tree/f540342e9166f810101a5b223c3ace24ba8f6955). The manual does not install or start robot software. HOLD remains in force.

## Add a new result

1. Preserve the dated originals privately. Check the dates, units, permission to publish, media tracks, hidden metadata and names before moving a reviewed derivative into this manual. Keep raw sensor captures, secrets, AI records, personal material and local indexes outside Git. Archived HTML and controller programs are inert sources. Do not publish another executable copy.
2. On a clean manual branch, copy [the example](examples/experiment.json) to `notebook/topics/sample-timing.json`. For a real experiment, change the filename and its matching ID together. Replace the example with the question, setup, observation, a counterexample or limitation, both readings and exact evidence links. Keep facts and units in the shared facts object. Refer to each key as `{elapsed}` in both paragraphs. Use the shared severity `hold` for a HOLD section. A view is optional.
3. Record a test or source as `tests:test_scan_lesson.py`, `code:argus_avoidance/scan_lesson.py`, `root:robot_control/check_offline.py`, `file:robot_control/LEARN.md` or `topic:missing-scan`. Use only existing reviewed files. The field `related` lists topic IDs. The registry supplies the area list, timeline, search and reader. Regular repository files appear through discovery even when a specific guide is pending.
4. Compare both readings with the evidence. Check each warning and limitation with an independent reader. Stage only those source files and reviewed dependencies. From the manual root, record the reviewed ID and rebuild. Substitute the actual ID for the example.

```sh
git add -- notebook/topics/sample-timing.json
python -B notebook/build.py --record-review sample-timing
python -B notebook/build.py --check
```

5. Inspect the staged file list and bytes, including the regenerated catalog, registry, edition report and review digests. Stage those four files explicitly. Run the browser checks on a clean export. Publish through the normal reviewed branch process. Verify the remote branch, deployment and freshly loaded Pages assets separately.

Keep a number and its unit together in one shared fact. The checks compare numbers, units, fact keys and the words in each reading. They reject a missing value, a paragraph copied with minor edits and a changed dependency. There is one heading, table, warning level and evidence link for both readings. The coverage report counts these shared items separately from the number of paired texts.

The review file detects stale prose or evidence. It does not perform a human review. Updating a cited file needs a new review of affected topics. The reserved IDs `_movies`, `_tests` and `_code` bind the movie list and bytes, test descriptions and receipts, and source and revision indexes. Update only the affected entries after review. A new movie needs its own paired caption and a link to a reviewed topic in `movies.json`. Use a dated release stamp in the builder for a new public snapshot.

## Build and preview

Use Python 3.10 or later and Git. Keep the recorded line endings when checking out the source. The original brush-width CSVs retain their CRLF endings and checksums. For a whitespace review that accepts these line endings, use `git -c core.whitespace=cr-at-eol diff --cached --check`. The site uses local HTML, CSS, JavaScript, JSON, SVG and media files. No bundler, site generator, external service worker or client secret is required. A checkout uses tracked names plus reviewed topic files. A clean export uses its own catalog. Running the builder twice on identical inputs must leave the bytes unchanged.

```sh
python -B notebook/build.py
python -B notebook/build.py --check
python -B notebook/test_build.py
```

For a loopback preview, use the supplied preview command in the manual root with a reviewed export only. It serves the manual at its Pages path and limits active files. The original handbook and its code snapshot stay unchanged.

```sh
python -B notebook/preview.py
```

Run `node --test dashboard-replays.test.cjs notebook/dashboard.test.cjs` with Playwright and its test browsers available. The tests supply local responses for GitHub. A matching reference checkout can verify the test catalog offline with `python -B notebook/tools/tests_index.py PATH_TO_CODE_CHECKOUT --check`. The registration viewer has a separate check, `python -B notebook/tools/registration.py PATH_TO_CODE_CHECKOUT --check`. It reads the matrix, reflections and line-segment comparisons from five pinned data files. Both tools read Git objects without running the source programs. A source refresh requires its own audit, receipt matching, pin updates and paired review. Do not promote a new branch revision automatically.

## Files and evidence

- `index.html`, `dashboard.css` and `dashboard.js` provide the manual shell and original file reader. `notebook/app.js`, `book.css` and `labs.js` provide the two readings, navigation and reviewed viewers. The site never executes a selected document.
- `notebook/topics/` holds the editable topic records. `data/` holds reviewed tables, test and code indexes and viewer data. `media/` adds the simulation movies that had no identical copy in the manual. Existing manual movie paths stay unchanged.
- `notebook/registry.json` and `edition-report.json` are generated from reviewed records. Search uses the two authored readings, source labels, tags, filenames and existing archive aliases. It does not copy words from every historical document into a public index. Use the original file to check wording. `catalog.json` lists the dated site snapshot and per-file Git blob IDs. Its base revision identifies the pre-migration source. A deployed copy can include additions after that base. A live listing pins raw reads to the resolved branch commit. Files cited by a reviewed guide stay on the reviewed version if the branch moves. The registry carries the file identities for each lesson even if the wider catalog fails. The reader compares the Git blob ID of each cited text, interactive dataset, test index and code index with the reviewed copy before displaying it. A changed dataset disables that replay until a matching copy loads. The reader still shows the explanation. Downloads of reviewed text reuse the verified bytes. The wider file list and test and code indexes load separately so a slow response does not block unrelated lessons. Streaming media use the reviewed path and listing, with byte checks at release. A separate comparison link identifies a different version on GitHub. A cached tree may outlive the matching file. The viewer labels a site fallback separately.
- `#files`, `#file=robot_control%2FLEARN.md&section=1-run-one-experiment`, `#topic=straight-stop&edition=engineering` and `#test=robot_control%2Fargus_avoidance%2Ftests%2Ftest_scan_lesson.py` illustrate stable public routes. The previous dashboard copies remain at their original paths. Private PC records never use public deep links.

## Reversal

Identify the release commit from the reviewed deployment record. On a fresh branch from current main, use `git revert <dashboard-commit>` for a single-commit release. Review conflicts and later changes before accepting the patch. Test the candidate, use normal branch review, then compare Pages with the new revert commit. Do not force-push, erase history or copy the historical workbench over the site. The pre-migration reference was `08eda37a1e70f3d0b579f4c3f9f590029a504247`.
