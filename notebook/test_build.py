"""Pure file and build tests. No network, project code execution or hardware."""
import copy
from collections import Counter
import json
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import build


class EditorialChecks(unittest.TestCase):
    def setUp(self):
        self.path = "notebook/topics/straight-stop.json"
        self.topic = build.load(self.path)

    def test_good_pair(self):
        self.assertIn("limits", build.check_topic(self.topic, self.path))

    def test_removed_student_warning(self):
        del self.topic["sections"][-1]["student"]
        with self.assertRaisesRegex(build.CheckError,"missing reading"):
            build.check_topic(self.topic,self.path)

    def test_student_time_unit(self):
        block = self.topic["sections"][0]
        block["student"] = block["student"].replace("{left}", "250 s")
        with self.assertRaisesRegex(build.CheckError,"missing or unknown fact"):
            build.check_topic(self.topic,self.path)

    def test_plain_units_and_copied_filler(self):
        with self.assertRaisesRegex(build.CheckError, "unit mismatch"):
            build.paired(dict(student="The reply took exactly 25 ms in this example.",
                              engineering="The measured round trip was 25 s on this clock."),"trial")
        for bad in ["", "TODO " * 19, self.topic["sections"][0]["engineering"]]:
            with self.subTest(bad=bad[:12]):
                self.topic["sections"][0]["student"] = bad
                with self.assertRaises(build.CheckError):
                    build.check_topic(self.topic,self.path)

    def test_rewording_requires_more_than_punctuation(self):
        block = self.topic["sections"][0]
        block["student"] = "Here, " + block["engineering"].replace("the ", "this ", 1)
        with self.assertRaisesRegex(build.CheckError, "near-identical"):
            build.check_topic(self.topic, self.path)

    def test_symbol_units_and_placeholder_suffixes(self):
        for first, second in [("38%", "38"), ("0.5°", "0.5"), ("2 m/s", "2 mm/s"), ("4 MB", "4 KB")]:
            with self.subTest(first=first, second=second):
                with self.assertRaisesRegex(build.CheckError, "unit mismatch"):
                    build.paired(dict(student="The example shows " + first + " on this screen.",
                                      engineering="The archived observation reports " + second + "."), "reading")
        with self.assertRaisesRegex(build.CheckError, "unit in the shared fact"):
            build.paired(dict(student="The response arrived after {delay} ms.",
                              engineering="Round-trip latency was {delay} s."), "time", facts={"delay":"25"})

    def test_duplicate_section(self):
        self.topic["sections"].append(copy.deepcopy(self.topic["sections"][0]))
        with self.assertRaisesRegex(build.CheckError, "duplicate section"):
            build.check_topic(self.topic,self.path)

    def test_reject_private_location_and_execution(self):
        for marker in ("file:" + "///private/fixture","<" + "script>fixture","../outside"):
            with self.subTest(marker=marker):
                with self.assertRaises(build.CheckError):
                    if marker.startswith("."):
                        build.clean(marker)
                    else:
                        build.validate_public({"label":marker},"fixture")


class ControlledIntake(unittest.TestCase):
    """Exercise actual discovery and generation in a disposable, isolated manual."""
    @classmethod
    def setUpClass(cls):
        tmp = TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        root = Path(tmp.name).resolve()
        directory = root/"notebook"
        names = {"notebook/reviewed.json","notebook/movies.json","notebook/revisions.json",
                 "notebook/data/code.json","notebook/data/tests.json","notebook/data/test-evidence.json",
                 "notebook/examples/experiment.json"}
        for path in sorted((build.BOOK/"topics").glob("*.json")):
            name = path.relative_to(build.SITE).as_posix()
            names.add(name)
            t = build.load(name)
            names.update(l["target"][5:] for l in t["links"] if l["target"].startswith("file:"))
            if t.get("dataset"):
                names.add(t["dataset"])
        names.update(m["path"] for m in build.load("notebook/movies.json"))
        for name in names:
            path = root/name
            path.parent.mkdir(exist_ok=True,parents=True)
            shutil.copyfile(build.clean(name), path)
        (root/"catalog.json").write_bytes(build.render({"files":[{"path":name} for name in names]}))
        for key,value in [("SITE",root),("BOOK",directory)]:
            change = patch.object(build,key,value)
            change.start()
            cls.addClassCleanup(change.stop)
        cls.root = root
        cls.example = "notebook/topics/sample-timing.json"

    def test_repeatable_and_stale_guard(self):
        baseline = build.generate()
        first = {p:build.clean(p).read_bytes() for p in build.GENERATED}
        build.generate(check=True)
        self.assertEqual(first, {p:build.clean(p).read_bytes() for p in build.GENERATED})
        # Neither author names nor paths from an untracked PC file can enter generated artifacts.
        canary = "untracked-" + "owner-fixture"
        (self.root/(canary+".md")).write_text(canary,encoding="utf-8")
        shutil.copyfile(build.clean("notebook/examples/experiment.json"),build.clean(self.example))
        with self.assertRaisesRegex(build.CheckError,"Unreviewed"):
            build.generate()
        new = build.generate(review=["sample-timing"])
        self.assertEqual(new["topics"],baseline["topics"]+1)
        self.assertEqual(new["sections"],baseline["sections"]+2)
        self.assertEqual(new["pairedReadings"],baseline["pairedReadings"]+2)
        self.assertEqual(new["pairedReadings"],sum(new["pairedByType"].values()))
        self.assertGreater(new["sharedFacts"],baseline["sharedFacts"])
        registry = build.load("notebook/registry.json")
        self.assertEqual(set(registry),{"version","date","reference","topics","movies","commits","guides","evidence"})
        self.assertEqual(registry["version"],2)
        pins = {f["path"]:f for f in registry["evidence"]}
        self.assertEqual(len(pins),len(registry["evidence"]))
        self.assertEqual(set(pins),set(registry["guides"]) | {"notebook/data/code.json","notebook/data/tests.json"})
        catalog = {f["path"]:f for f in build.load("catalog.json")["files"]}
        for path,row in pins.items():
            self.assertEqual(row,catalog[path])
            self.assertEqual(row,build.catalog_entry(path))
        sample = next(r for r in registry["topics"] if r["id"]=="sample-timing")
        self.assertEqual(sample["area"],"simulations")
        self.assertEqual(sample["related"],["manual-stop"])
        self.assertIn(self.example,{r["path"] for r in build.load("catalog.json")["files"]})
        self.assertIn("sample-timing",build.load("notebook/edition-report.json")["coverage"])
        for f in build.GENERATED:
            self.assertNotIn(canary.encode(),build.clean(f).read_bytes())
        build.generate(check=True)
        # A cited file is an evidence dependency, not permission to republish its words in search.
        fixture = build.clean("robot_control/LEARN.md")
        original = fixture.read_bytes()
        marker = b"privatecanaryinheritedword"
        before = build.load("notebook/reviewed.json")
        bindings = [t["id"] for t in registry["topics"] if any(
            link["target"] == "file:robot_control/LEARN.md" for link in t["links"])]
        self.assertTrue(bindings)
        try:
            fixture.write_bytes(original + b"\n" + marker + b"\n")
            build.generate(review=bindings)
            for f in build.GENERATED:
                self.assertNotIn(marker,build.clean(f).read_bytes())
        finally:
            fixture.write_bytes(original)
            build.clean("notebook/reviewed.json").write_bytes(build.render(before,2))
            build.generate()
        good = build.load(self.example)
        for change in ("severity","unit","caveat","dependency"):
            t = copy.deepcopy(good)
            if change == "severity":
                t["sections"][-1]["severity"] = "note"
            if change == "unit":
                t["sections"][0]["facts"]["elapsed"] = "35 s"
            if change == "caveat":
                t["sections"][-1]["student"] = "Only the return of a reply was checked during the computer experiment."
            if change == "dependency":
                t["links"][0]["target"] = "file:missing-input.json"
            build.clean(self.example).write_bytes(build.render(t))
            with self.subTest(change=change):
                with self.assertRaisesRegex(build.CheckError,"stale readings|missing source"):
                    build.generate(check=True)
        build.clean(self.example).write_bytes(build.render(good))
        original = build.clean("notebook/data/manual-stop.json")
        original.write_bytes(original.read_bytes()+b" ")
        with self.assertRaisesRegex(build.CheckError, "manual-stop"):
            build.generate(check=True)


class Evidence(unittest.TestCase):
    def test_schedule_results(self):
        traces = build.load("notebook/data/straight-stop.json")
        self.assertEqual(len(traces),88)
        events = 0
        for record in traces.values():
            for k in ("unchanged","candidate"):
                r = record[k]["events"]
                self.assertEqual([e["order"] for e in r],list(range(1,len(r)+1)))
                self.assertEqual([e["ms"] for e in r],sorted(e["ms"] for e in r))
                events += len(r)
        self.assertEqual(events,6358)
        for when,target in [("before",250),("after",599)]:
            row = traces["renewal_"+when+"_commit_both_stops_lost"]
            self.assertEqual([int(row[k]["first_zero_from_stop_ms"]) for k in ("unchanged","candidate")],[599,target])
            for key in ("unchanged", "candidate"):
                self.assertEqual([int(row[key][field]) for field in ("stop_writes", "stops_lost",
                                 "stops_accepted", "stop_replies_consumed")],[2,2,0,0])
        manual = build.load("notebook/data/manual-stop.json")
        r = next(r for r in manual if r["id"]=="during_preparation_304_all_missing")
        self.assertEqual(r["first"]-r["notice"],654000)

    def test_receiver_only_example(self):
        page = build.load("notebook/topics/straight-stop.json")
        values = next(s for s in page["sections"] if s["id"] == "receiver")["facts"]
        n = {k:int(v.removesuffix(" ms").replace(",", "")) for k, v in values.items()}
        self.assertEqual((n["trials"],n["initial"]), (88,350))
        self.assertEqual(n["arrival"], n["initial"]-1)
        self.assertEqual(n["bound"], n["arrival"]+n["initial"])
        self.assertEqual(n["later"], n["bound"]-1)
        self.assertEqual(n["extra"], n["later"]+n["initial"])

    def test_published_stop_scores_follow_the_runs(self):
        traces = list(build.load("notebook/data/straight-stop.json").values())
        page = build.load("notebook/topics/straight-stop.json")
        summary = next(s for s in page["sections"] if s["id"] == "checks")
        rows = summary["table"]
        self.assertEqual(rows[0], ["Check", "Original", "Candidate"])
        gates = ["cancellation", "deadline at handoff", "acknowledgement", "false freshness"]
        self.assertEqual(len(rows), len(gates)+1)
        for column, key, field in [(1, "unchanged", "first"), (2, "candidate", "second")]:
            def score(records):
                count = sum(row[key]["verdict"] == "pass" for row in records)
                return f"{count}/{len(records)}"
            self.assertEqual(summary["facts"][field], score(traces))
            for gate, row in zip(gates, rows[1:]):
                sample = [r for r in traces if r["gate"] == gate]
                self.assertTrue(sample)
                self.assertEqual(row[column], score(sample), gate)
        self.assertEqual(summary["facts"]["schedules"], str(len(traces)))
        events = sum(len(r[k]["events"]) for r in traces for k in ("unchanged","candidate"))
        self.assertEqual(summary["facts"]["events"], f"{events:,}")

    def test_archived_stop_movie_traces(self):
        t = build.load("notebook/topics/stop-distance.json")
        for name, values in {"timer": (.8, 22.96), "lag": (.8, 54.96),
                             "obstacle": (.6, 22.96), "blocked": (None, None)}.items():
            rows = build.load(t["inputs"][name])
            self.assertEqual([round(r["t"]*1000) for r in rows],list(range(20,2001,20)))
            onset = next((i for i,r in enumerate(rows) if r["stop_path"] is not None),None)
            if onset is None:
                self.assertEqual(name,"blocked")
                self.assertTrue(all(r["v"] == r["command"] == 0 and r["phase"] == "fault" for r in rows))
                continue
            self.assertEqual(rows[onset]["t"],values[0])
            ref = rows[onset - 1]["x"]
            self.assertTrue(all(r["stop_path"] == ref for r in rows[onset:]))
            self.assertAlmostEqual((rows[-1]["x"]-ref)*1000,values[1])
        lag = build.load(t["inputs"]["lag"])
        self.assertEqual(next(r["t"] for r in lag if r["phase"]=="fault"),1.04)

    def test_disjoint_room_controls_and_mirror_counts(self):
        d = build.load("notebook/data/sweep-fit.json")
        self.assertEqual(d["ref"], build.PIN)
        groups = d["groups"]
        self.assertEqual(len(groups), 93)
        self.assertEqual(sum(r["pairs"] for r in groups if r["truth"] == "motion"),306)
        self.assertEqual(sum(r["pairs"] for r in groups if r["truth"] == "stationary"),291)
        self.assertEqual(sum(r["pairs"] for r in groups if r["trial"] == "shared"),3)
        for fit, matches, asymmetry in [("strict",557,10),("study",568,11)]:
            self.assertEqual(sum(r[fit+"_matched"] for r in groups),matches)
            self.assertEqual(sum(r[fit+"_false_motion"] or 0 for r in groups),3)
            self.assertEqual(sum(m[fit] for m in d["mirrors"].values()),asymmetry)
        for draw, accepted, lost, gained in [("original",540,30,13),("repeat",539,26,14)]:
            row = d["runs"][draw]["variants"]["symmetric_edges_and_residual_ties"]
            self.assertEqual([row["matches"],row["lost_vs_baseline"],row["gained_vs_baseline"],
                              row["disagreements"]],[accepted,lost,gained,0])

    def test_scans_and_study_overlap(self):
        scans = build.load("notebook/data/morning-scan-alignment.json")
        self.assertEqual(len(scans),48)
        self.assertEqual(sum(s["status"]=="Y" for s in scans),33)
        self.assertEqual(sum(s["next"]=="link" for s in scans),8)
        self.assertEqual(sum(s["next"]=="reset" for s in scans),17)
        receipts = build.load("notebook/data/test-evidence.json")["tests"]
        studies = {k:{n for n,runs in receipts.items() if any(r["study"]==k and r["status"]=="passed" for r in runs)}
                   for k in ("school-offline","phase-1-unit")}
        a,b = studies.values()
        self.assertEqual((len(a),len(b),len(a&b),len(a|b)),(1115,115,101,1129))


if __name__ == "__main__":
    unittest.main(verbosity=2)
