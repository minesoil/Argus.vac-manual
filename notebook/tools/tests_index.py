"""Generate the public Argus test index from a pinned local Git tree."""
import argparse
import ast
from collections import Counter, defaultdict
import json
import os
from pathlib import Path, PurePosixPath
import re
import subprocess

REF = "f540342e9166f810101a5b223c3ace24ba8f6955"
SCHOOL_REF = "56fe1b40ca6796c54b050ac1b27ee81620f198f0"
DATA = Path(__file__).resolve().parents[1] / "data"
PYTHON_BASE = "robot_control/argus_avoidance/tests/"
ENV = dict(os.environ, GIT_OPTIONAL_LOCKS="0", GIT_NO_LAZY_FETCH="1",
           GIT_ALLOW_PROTOCOL="", GIT_NO_REPLACE_OBJECTS="1", GIT_PAGER="cat",
           GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL=os.devnull)


def git(checkout, *args):
    return subprocess.run(["git", "-C", str(checkout), *args], env=ENV, check=True,
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE).stdout


def tree(checkout, ref):
    """Read tree metadata from Git, independent of checked-out files and filters."""
    result = {}
    for line in git(checkout, "ls-tree", "-r", "-z", ref).split(b"\0"):
        if line:
            metadata, path = line.split(b"\t", 1)
            mode, kind, blob = metadata.decode("ascii").split()
            if kind == "blob" and mode in {"100644", "100755"}:
                result[path.decode("utf-8")] = blob
    return result


def module_classes(source):
    functions = ast.parse(source).body
    for node in functions:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            if node.name.startswith("test_"):
                yield node, None
        elif isinstance(node, ast.ClassDef):
            for method in node.body:
                if isinstance(method, (ast.FunctionDef, ast.AsyncFunctionDef)) and method.name.startswith("test_"):
                    yield method, node.name


def python_tests(path, source):
    stem = PurePosixPath(path).stem
    for node, test_class in module_classes(source):
        qualified = ".".join(part for part in ("tests", stem, test_class, node.name) if part)
        yield {"name": node.name, "line": node.lineno, "id": qualified, "status": "unverified"}


def module_paths(blobs):
    return [path for path in blobs if
            (path.startswith(PYTHON_BASE) and PurePosixPath(path).name.startswith("test_")
             and path.endswith(".py")) or
            (path.startswith(PYTHON_BASE) and path.endswith(".js")) or
            (path.startswith("robot_control/firmware/") and "/tests/" in path) or
            path == "robot_control/check_offline.py"]


def source_dates(checkout, paths):
    dates = {}
    raw = git(checkout, "log", "--format=%x1f%cI", "--name-only", REF, "--", *paths)
    for line in raw.decode("utf-8").splitlines():
        if line.startswith("\x1f"):
            date = line[1:][:10]
        elif line:
            dates.setdefault(line, date)
    return dates


def sources(checkout, ref, blobs, paths):
    if not paths:
        return {}
    return {path: git(checkout, "cat-file", "blob", blobs[path]).decode("utf-8-sig") for path in paths}


def non_python_entries(path, source):
    file = PurePosixPath(path)
    if "stubs" in file.parts:
        return []
    if file.suffix == ".js":
        # Browser scripts contain both named functions and assertions in script
        # bodies. Include titled validation functions and the program entry.
        patterns = {
            "controller33_stop_check.js": r"^\s*(?:async )?function\s+(checkUnconfirmed|interruptedGesture|interruptedNeutralDrive|main)\s*\(",
            "browser_check.js": r"^\s*(?:async )?function\s+(main)\s*\(",
        }
        pattern = patterns.get(file.name)
        if not pattern:
            return [{"name": "script body", "line": 1, "status": "unverified", "kind": "entry point"}]
    elif file.suffix == ".cpp":
        pattern = r"^\s*int\s+(main)\s*\("
    else:
        pattern = r"^\s*def\s+(main)\s*\("
    return [{"name": match.group(1), "line": number, "status": "unverified",
             "kind": "entry point" if match.group(1) == "main" else "named scenario"}
            for number, line in enumerate(source.splitlines(), 1)
            if (match := re.search(pattern, line))]


def label_suite(path):
    if path.startswith(PYTHON_BASE) and path.endswith(".py"):
        return "Python unittest"
    if path.endswith(".js"):
        return "Node browser fixture"
    if path.endswith("check_offline.py"):
        return "Offline runner"
    if "/stubs/" in path or path.endswith("sketch_fixture.cpp"):
        return "Firmware host fixture"
    if path.endswith(".cpp"):
        return "Host C++"
    return "Firmware protocol check"


def build(checkout, receipt):
    if receipt["testedRefs"] != {"school-offline": SCHOOL_REF, "phase-1-unit": REF}:
        raise ValueError("Reviewed receipt revisions differ from the registry pins")
    blobs = tree(checkout, REF)
    paths = module_paths(blobs)
    dates = source_dates(checkout, paths)
    exact_sources = sources(checkout, REF, blobs, paths)
    modules = []
    names = set()
    for path in paths:
        source = exact_sources[path]
        suite = label_suite(path)
        tests = list(python_tests(path, source)) if suite == "Python unittest" else non_python_entries(path, source)
        if suite == "Python unittest":
            description_key = PurePosixPath(path).stem.removeprefix("test_")
        else:
            description_key = path
        title, subsystem, version, student, engineering = DESCRIPTIONS[description_key]
        for test in tests:
            test_id = test.get("id")
            if test_id:
                if test_id in names:
                    raise ValueError(f"Duplicate test ID {test_id}")
                names.add(test_id)
            evidence = receipt["tests"].get(test_id)
            if evidence:
                for run in evidence:
                    if run["blob"] != blobs[path]:
                        raise ValueError(f"Evidence blob differs for {test_id}")
                test["status"] = "passed" if any(run["status"] == "passed" for run in evidence) else evidence[0]["status"]
                test["study"] = evidence[-1]["study"]
                test["history"] = [{key: value for key, value in run.items() if key != "blob"} for run in evidence]
        executable = receipt["executables"].get(path)
        if executable:
            if executable["blob"] != blobs[path]:
                raise ValueError(f"Evidence blob differs for {path}")
            for test in tests:
                if test.get("kind") == "entry point":
                    test["status"] = executable["status"]
                    test["study"] = executable["study"]
        row = {"path": path, "blob": blobs[path], "suite": suite, "subsystem": subsystem,
               "version": version, "date": dates[path], "dateMeaning": "most recent source commit at pin",
               "title": title, "student": student, "engineering": engineering, "tests": tests}
        if executable:
            row["suiteStatus"] = executable["status"]
            row["study"] = executable["study"]
        modules.append(row)
    unknown = receipt["tests"].keys() - names
    if unknown:
        raise ValueError(f"{len(unknown)} evidence rows do not match the pinned test source")
    return {"schemaVersion": 1, "ref": REF, "modules": modules, "studies": STUDIES,
            "counts": {"modules": len(modules), "pythonModules": sum(m["suite"] == "Python unittest" for m in modules),
                       "namedPythonTests": len(names),
                       "pythonTestStatuses": dict(Counter(t["status"] for m in modules for t in m["tests"] if "id" in t)),
                       "receiptOverlap": sum(len({r["study"] for r in records}) > 1 for records in receipt["tests"].values())}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("checkout", type=Path)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--source-summary", action="store_true",
                        help="print exact test identifiers to help review the paired notes")
    args = parser.parse_args()
    if args.source_summary:
        blobs = tree(args.checkout, REF)
        paths = [p for p in module_paths(blobs) if p.startswith(PYTHON_BASE) and p.endswith(".py")]
        for path, source in sources(args.checkout, REF, blobs, paths).items():
            tests = list(python_tests(path, source))
            step = max(1, len(tests) // 4)
            sample = " | ".join(test["name"].removeprefix("test_") for test in tests[::step][:6])
            print(f"{PurePosixPath(path).stem.removeprefix('test_')} ({len(tests)}) {sample}")
        return

    evidence = json.loads((DATA / "test-evidence.json").read_text(encoding="utf-8"))
    expected = json.dumps(build(args.checkout, evidence), ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    output = DATA / "tests.json"
    if args.check:
        if output.read_bytes() != expected.encode("utf-8"):
            raise SystemExit("Test registry differs from the pinned source and reviewed evidence")
    else:
        output.write_bytes(expected.encode("utf-8"))



# Paired notes describe the checked condition and how the fixture presents it.
# Keep result claims in the reviewed evidence bridge, separate from expectations.
PYTHON_NOTES = """
[Control and Stop]
adapter|Controller adapter|A fake clock and sample scans check that old or tilted scans and bad guard replies can't authorize driving.|The adapter fixture probes scan-age preservation, a clock rewind reset, tilt rejection, guard request anchoring and nonfinite status fields.
control33|Which owner may drive|The tests queue commands, change who owns control and request Stop. Queued commands must lose permission when Stop takes over.|Queued arm and drive are revoked on Stop, owner checks gate drive, and the preview policy exposes no movement path.
disarmed_ready|Readiness while disarmed|The fixture sends gaps and frozen sensor data while Argus waits. It checks that readiness needs current evidence and the wait has a cutoff.|Scripted sweep, camera and USB faults must invalidate readiness while leaving an absolute bound on incomplete-sweep recovery.
follow|Camera line-follow ownership|The test fakes a camera and a session. When it loses the tape or a capture fails, it checks that Stop applies to the same session.|The fixture asserts an explicit arm and drive sequence, rejects an invalid epoch and checks session-scoped Stop after tape loss or capture failure.
link_check|Stop through a link interruption|The simulated link goes down and comes back. A Stop between those events is required, with no reboot, new movement or pending Start.|An ordered observation stream requires a Stop strictly inside the outage and rejects epoch changes, motion, pending Start and repeated scans.
manual33|Manual control limits|The samples check that only the manual owner can use its current permission and changing the motor board identity blocks arming.|The controller tests bind manual scope and lease to hardware identity, gate development authority and restrict read keep-alive behavior.
manual_guard|Manual freshness guard|The tests hand the guard stale, invalid and replayed reports. Only a fresh report from the right session may report clear.|Faults and nonfinite reports cannot clear the guard. It validates the claim token, a monotonic sequence and bounded processing time.
manual_timing_study|Manual timing boundaries|A controlled clock moves fake requests either side of their age limit and checks that Stop still runs. An expired permission cannot start the next action.|The clock fixtures probe one microsecond on each side of admission, the independent Stop path and the cleanup fault after a delayed grant.
mega33|Motor-board message handling|The fake connection sends old, late and missing replies. Arming, driving and cleanup must handle those replies within their stated limits.|The fixtures exercise serial compatibility, a shared read and write budget, stale reply revocation and independent Stop cleanup confirmation.
protected_straight|Straight-run protection|The simulated straight run checks for a stuck or drifting wheel and missing feedback. A quiet loop alone cannot show that the robot stopped.|The fixture exercises interlocks and feedback timestamps, checks both drift and stall, and distinguishes a coast interval from measured cessation.
qualify_straight|Stopped qualification checks|The fake link rejects nonzero requests and mismatched hardware. Even a Stop reply at the cutoff is too late to count.|The offline qualification fixture checks zero-only traffic, hardware identity, readiness vetoes and the exclusive Stop acknowledgement deadline.
serial_control|Serial controller exchange|The fixture breaks replies into pieces and inserts boot noise and wrong reply IDs. It checks that only the current request gets credit.|A fake serial channel checks fragmentation, reply identity, session expiry, missing replies and session-scoped cleanup.
simulated_stop_tail|Stop after simulated scan loss|With seed 17, the simulation loses a scan and then receives Stop. The tests check that it adds no requests to the queue during cancellation.|The seed-17 dropout and Stop fixture checks that no requests enter the queue while the simulated cancellation proceeds.
stopped_state|Checking a stopped response|A fake response must include every stopped condition. Invalid responses or replies beyond the deadline cannot confirm Stop.|Validation checks fixed read-only request handling, numeric bounds, all stop predicates and the deadline through trust setup and decoding.
straight_run|Limits on a straight run|The samples advance a fake clock, age the scan and expire readiness. Another command cannot extend the original run limit.|The fixture varies clock state, scan freshness, qualification age and startup timing, and asserts that the run cap is nonrenewable.
straight_stop_study|Straight-run Stop races|The fake receiver separates a lost Stop from a lost reply and compares whether an earlier drive had already been sent.|The in-memory study asserts request commitment order, independent receiver state, matched Stop receipts and watchdog cleanup across paired schedules.
usb_bridge|Single USB owner|A fake USB device checks who receives state and control requests and how the bridge reports a lost reply.|The bridge fixtures preserve the single-owner boundary across status, connection loss, stale claims and compatibility records.
usb_link33|USB reconnect behavior|The tests replace or drop a fake USB path. An old confirmation or a reconnect must not revive the previous session.|Replacement, hangup and link loss invalidate the session. The fixtures preserve Stop behavior while checking motion refusal and restart guidance.

[Camera and sensing]
camera_health|Camera input health|Dark, malformed and delayed pictures test the difference between a camera reading and evidence of motion.|The fixtures measure luma, reject malformed JPEG inputs, reset tracking after capture failure and enforce source-age and processing deadlines.
camera_motion|Camera motion from pictures|The tests shift sample pictures by a known amount, change their size and repeat pixels to check when a motion estimate is valid.|Generated frame pairs exercise shift and sign, patch constraints, timestamp handling and rejection of unsupported image geometry.
camera_session|Stopped camera session|The tests stop and crash a fake camera process to check that it keeps complete rows in order and finishes startup on time.|The fixture covers process readiness and bounded handshake, complete-row retention after child failure and propagation of context exceptions.
floor_calibration|Floor camera calibration|The fixtures shift and warp sample views. They check which frames and floor distances can support a scale and motion estimate.|Image transforms and metric-flow examples check scale, sign, perspective, warp validation and minimum usable frame evidence.
line_preview|Line-follow camera preview|Fake frames carry their own capture times. A stale view, missing tape or a gap hidden by a crop must stop the preview.|The fixture preserves source capture age, invalidates stale frames on failed reads and checks tape confidence around crop edges.
obstacles|Floor obstacle detector|The tests mix shadows, dark and thin objects and open floor in sample images. A bad calibration cannot give a clear result.|Synthetic floor scenes cover watched-region boundaries, contrast and thin obstacles, calibration validity and preventing obstacle pixels from adapting into floor.
onboard_camera|Camera fit across a scan|Sample frames bracket a scan in time. Failed captures and broken fits interrupt the chain, and the tests reject guesses outside the bracket.|The tracker checks bounded interpolation without extrapolation, failed-fit reference resets, timestamp precision and a shared request deadline.
onboard_check|Guarded onboard observations|The fixtures vary camera readiness, cancellation and sensor identity. The report may use only observations taken inside the allowed time.|The orchestrator tests optional camera lead against a shared deadline, rejects identity failures, and drops overlap evidence after cancellation.
onboard_overlap|Which camera frames belong to a scan|A sample fully inside a scan can count as an observation. A tracking result needs a real pair with valid times.|Fixtures distinguish contained frames, accepted pairs and empty sweeps, and reject duplicate times or chains broken by a raw capture gap.
onboard_pipeline|One deadline for both sensors|The fake camera and LiDAR share one window. Starting the camera or canceling a lead cannot stretch that window.|The guarded pipeline fixtures enforce the shared startup deadline and block cache reads after cancellation during camera lead.
pair_diagnostics|Counting scan and frame pairs|The fixtures mix good pairs, failures and gaps. A scan gets credit only once and display rounding cannot change which scan owns a pair.|Diagnostics score only verified bounded windows, require contiguous reference chains and assign pairs by unrounded timestamps.
pair_pipeline|What becomes the next camera reference|The same image after a gap cannot restart tracking by itself. The test compares a failed JPEG with a repeated poll.|The reference-policy fixtures distinguish an invalid JPEG that breaks continuity from a duplicate poll that preserves the current reference.
tracking_batch|Scoring whole tracking batches|The tests reject missing scenes, reordered seeds and short clips before counting results. Each clip keeps its own frame slots.|Batch validation checks the fixed seed partition and slot identity before pooling errors, with clip identity preserved across names.
tracking_challenges|Pictures that fool a tracker|Repeated patterns can look the same after different shifts. The tests check this ambiguity and keep failed frames in the totals.|Synthetic periodic and highlight scenarios verify exact endpoints, indistinguishable unequal shifts and fault slots with unknown ground truth.
tracking_scores|How tracking results are counted|Missing pictures and duplicates still use up a chance to track. The tests also separate a measured fit from a fit with a known answer.|Scoring validates opportunity denominators, pairs by both endpoints, and distinguishes accepted fits from known-error continuity and recovery.
tracking_study|Comparing two corner selectors|Both selectors see the same generated pictures. The tests check their starting points and watch what happens at a gap or scene cut.|The study fixtures compare the baseline with the uninstrumented tracker, constrain grid selection and keep synthetic truth separate across faults and cuts.

[LiDAR and mapping]
c1_bridge|Unknown LiDAR sectors|A fake bridge sends usable and broken scans. Missing sectors stay unknown, and failed scans cannot be used as clearance.|The bridge fixture exercises incomplete sweeps and validates fail-closed behavior on an invalid or unavailable source.
c1_continuity|Gaps between LiDAR revolutions|A short sensor revolution leaves a gap in the timeline. Complete revolutions keep their wire timestamps.|The tests compare full and truncated sweep boundaries and verify that a partial revolution cannot create a continuous timestamp sequence.
front33|Front LiDAR evidence|The sample scans cross the angle where readings wrap around. Unknown bins and a failed source stay unknown to the front check.|The fixtures test bearing wrap, edge sectors, unavailable transport and the distinction between point-only and sector evidence.
fusion|Combining earlier and current observations|A fake sensor travels past an obstacle and sees it again. The tests compare the two positions and prevent a duplicate from adding confidence.|Synthetic transforms probe reobservation through occlusion, cross-source disagreement and rejecting duplicate hit reinforcement.
lidar_hub|LiDAR relay freshness|The tests rotate sectors into the robot frame and keep unknown readings. A relay failure must not take the sensor itself offline.|The hub fixtures check orientation and fresh scans, rate-limited relaying, optional USB setup and independence of the C1 path from relay failure.
mapping_faults|Bad input around scan registration|The tests send scans in the wrong order, with bad data or with overlapping capture times. A later good scan must still be checked.|Registration fixtures enforce sweep type, sequence and freshness, distinguish touching from overlapping capture intervals, and test recovery.
offset_study|Estimating a shifted LiDAR scan|The study compares scans with a known move and checks that a failed match stays unknown instead of becoming zero movement.|Synthetic cases compare dense pruning to exhaustive inliers and prevent a larger reference or rejected alignment from altering the pose estimate.
point_observer|Counting complete LiDAR evidence|The tests feed incomplete and malformed readings between valid scans. Only eligible full readings may count as heading evidence.|Observer fixtures verify eligibility and bounded fresh reads, and distinguish a malformed intervening packet from a measured gap.
registration_edges|Valid scan edges across the seam|A missing sector must stay a gap even near the end of the angle scale. The tests compare edge choices with known match results.|The registration study tests seam intersections and missing-sector masks, preserves residual ordering and scores transitions against unrounded truth.
registration_matrix|Fair counts across registration cases|The test compares still and moving sample scans with and without noise. Each group needs its own fair number of comparisons.|Independent noisy controls and motion draws preserve the pair denominators, while each room reuses its single zero-noise stationary reference.
registration_mirrors|Checking mirrored scan rooms|The tests mirror rooms, rays and noise together, then check the generated scans before comparing alignment results.|Reflection fixtures preserve the ray and sector lattices, independently verify raycasts and record forward, reverse and bidirectional rejections.
registration_study|Comparing scan alignment methods|The tests repeat generated rooms and feed reordered or missing readings. A symmetric scene can leave more than one plausible match.|Study fixtures check repeatability, rejection of symmetry and continuity breaks caused by decimation, duplicates and malformed rows.
relative_observer|Comparing fresh relative scans|The check compares the closest readings from 72 sectors. It drops the pair when its starting scan gets too old during alignment and saves only counts and summaries.|The observer tests relative registration from 72 measured minima, freshness through alignment and aggregate-only reporting.
relative_ties|Choosing between almost equal wall matches|Sample wall positions test whether a tie changes the selected segment. The computed distance still has to stay correct.|Nearest-segment fixtures exercise deterministic near-tie order, preserve the measured distance and prevent crossing the inlier threshold on tie.
scan_study|LiDAR scan capture and matching|A fake capture changes ownership or times out. The study checks that extra points keep the original sector minimums.|Fixtures preserve minima with optional detailed points, make ownership and timeout terminal, and reject heading inference from circular geometry alone.
sweep_data|Shared sweep data format|The tests pass a scan with a missing sector through the shared helpers and check that it comes back unknown.|The replay and navigation tests verify alias compatibility and null-sector round trips without requiring legacy transport dependencies.
sweep_export|Exporting one LiDAR revolution|The tests pass a single scan through a fake export and check its missing reading. Closing it must leave a replacement socket alone.|Export fixtures cover native sweep records, precedence of service settings, socket replacement and nonblocking independence from control and Stop.
sweep_rehearsal|Rehearsing a sweep dropout|The replay drops sector 48 for 7 scans. It checks that old data stays out of the planner and tells a timing failure apart from a canceled run.|Socket fixtures omit sector 48 for 7 scans, reject stale navigation input and distinguish timeouts from cancellation.
sweep_shadow|Observing LiDAR sweeps on the side|The fixture follows full revolution boundaries. A first reference starts a chain, but only later consecutive registration can count.|Sweep observation tests preserve absolute revolution timing, distinguish reference initialization from registration and check one-record socket reads.
"""


PYTHON_NOTES += """
[Planning and coverage]
clearance_v2|Robot clearance while moving|The sample layouts put obstacles beside the wheels and near the corners. The tests check the space each part of the robot sweeps through.|The geometry fixtures exercise frozen dimensions, finite open-space bounds, sector-edge intrusion and the body envelope during translation and turns.
closed_loop_v2|Navigation with delayed feedback|The simulated robot turns and crosses a partition. A single missed scan triggers a pause, while persistent loss must end the run.|Closed-loop cases exercise delayed turning commands, map-free partition crossing and recovery versus persistent loss under feedback delay.
consensus_handoff|A heading change needs agreement|The tests give the system conflicting, late or missing estimates and watch whether it lets a new heading take over.|Handoff fixtures require current agreeing evidence and reject conflicting, stale or absent changes to the chosen heading.
core|Avoidance controller basics|The tests start with the robot disarmed, vary scan setup and add a dropout. They check required input and which stops stay in effect.|The core state machine fixtures check arming, scan configuration, mounting yaw and dropout latching independently of wall-follow clearance behavior.
corner|Turning around a corner|The tests place a nearby box against a larger background and vary the angle. They check wall loss, a partial scan and Stop during recovery.|Corner fixtures check near-return selection, cumulative recovery budget and terminal behavior after persistent wall loss, partial sweeps or cancellation.
corner_escape|Leaving a corner with measured clearance|A corner fixture rotates both the sensor position and its rays before judging a route out. It checks the fallback if the turn fails.|The tests project the exit after a rotation, target admissible positions during cooldown and count at most one selected turn edge per attempt.
corner_loop|Catching a return to the same corner|The test drives a repeated turn pattern and checks that a single ordinary U-turn goes through. A reset clears the old pattern.|The loop detector tests requisite repeated turns, neighborhood exclusions, expiration, duplicate assessment and clock rewind reset.
coverage_v21|Which floor has been visited|The simulated brush turns in place and crosses overlapping floor strips. Turning in place earns no extra floor coverage.|Coverage fixtures preserve within-mission visits, credit translational coverage after overlap and keep scan-loss and delayed-queue rules in control.
cycle_recovery|Getting out of a repeated turn cycle|The tests send a robot back to the same choice and budget its next move. Disagreeing movement estimates must keep the original failure visible.|Cycle fixtures exercise switched-point seeding, bidirectional motion limits, independent-navigation disagreement and retention of the initial failure.
decision_stability|Waiting for a stable plan|The tests alternate choices and remove scans. A real blockage can cancel immediately, while an escape route needs consistent evidence.|Fixtures assert immediate blocked-state cancellation and separately debounced escape decisions, with duplicate and gap handling.
direction_stability|Repeating a steering decision|A string of agreeing choices may continue. Mixed choices, vetoes or missing samples reset the evidence the tests expect.|Direction fixtures distinguish consecutive agreement from mixed observations, vetoes, gaps and explicit resets.
escape_scenarios|Choosing a backup exit|The simulator blocks the planned turn and tests whether another checked route works before falling back. A cancel must clear queued motion.|Scenario fixtures compare verified alternative exits, preserve narrow-end clearance and deadlines, and test cancellation during a queued turn.
escape_uncertainty|Checking the whole robot outline|The tests keep the same maximum width while changing the tires or corners. The new shape can change which turns fit.|Geometry cases check modified body footprints and observation uncertainty, requiring remaining evidence before offering an escape advisory.
geometry_parity|Matching fast and full geometry checks|The tests give optimized and full checks the same scans. Skipping distant returns must leave each clearance and rejection the same.|Parity fixtures compare pruned and unpruned clearance bounds and bit-for-bit pivot results, including bearings on either side of zero.
heading_consensus|Agreement across heading routes|Each route must contribute its own evidence before the estimator can report agreement.|The test removes one route at a time and requires evidence across the full heading consensus set.
heading_history_v2|Penalizing a return turn|The tests track a recent departure as the robot moves and turns. Distance from the original departure determines when the penalty clears.|Fixtures cover angle wrap, Euclidean displacement, original departure anchors and oldest-entry eviction from a bounded history.
heading_replay|Diagnosing mismatched heading readings|The test places near and far obstacles in the same part of a scan. The nearest return still controls that sector even when more returns disagree.|Replay fixtures preserve nearest-hit priority and vetoes, report wedge disagreement separately and check latching and reset behavior.
heldout_v2|Scoring separate rooms|The checks use held-back layouts to compare solid obstacles and where the robot can reach. The same shape rules apply to the paired runs.|Held-out scenario fixtures verify paired layouts, obstacle solids, forward sweep limits and connected reachable floor.
indoor|Indoor perimeter and lane coverage|The simulation follows the edge, then lanes and leftover patches. The tests check what happens after a missing scan or unconfirmed command.|The indoor fixtures test coverage stages, retained unacknowledged commands, scan-loss cutoffs and stall timing through intermittent holds.
landing_v37|First safe move out of recovery|A fresh estimate may let the robot choose clear forward travel after recovery. A stale reading preserves the choice for later review.|V3.7 tests check first eligible landing, stale preservation, pivot-veto fallback and single spending of the preference.
lidar_v2|LiDAR routes through tight spaces|The fixtures block a straight or square exit and compare a detour. Bad sensor information and old scans still rule out movement.|V2 navigation tests exercise alternative diagonal exits, mount validation, input faults and dropout deadlines.
loops_v22|Counting repeat visits and time limits|The tests count actual re-entry to an area and ignore repeated samples while the robot stays there. A pivot cannot buy extra time.|V2.2 fixtures validate re-entry accounting and wraparound, preserve the original reserve limit and exclude pivots from progress deadline renewal.
mission_v2|Mission lifecycle|The tests try to restart after a fault and move the clock through a Stop timeout. Only fresh stopped evidence can support a new start.|The mission state-machine checks preserve absolute mission and Stop deadlines, separate cancellation from scan freshness, and require a stopped reset before rearming.
navigation33|Older V33 floor navigation|The fixtures move through an uneven room and combine several pose estimates. They check that disagreements and unmeasured moves earn no coverage.|Navigation tests compose registered arcs across keyframes, reject invalid inputs before planning and separate provisional anchors from later motion evidence.
navigation_faults_v36|V3.6 navigation under scan faults|The fixtures send an incomplete scan, then either a usable scan or a long gap. They check that an overdue run stops and clears queued motion.|V3.6 integration tests distinguish transient valid-registration recovery from expired or invalid metadata, and require pending requests to drain on fault or cancellation.
navigation_scenarios|What counts as navigation progress|A blocked route cannot add progress without movement. The tests also keep a held Start from restarting a faulted mission.|Scenario fixtures exercise detour and timeout behavior, contradictory standstill evidence and the requirement for a fresh Start after reset.
navigation_v2|How V2 selects its next move|The tests start with fresh or stale observations and check whether recovery gets charged once. Waiting counts as no movement.|The supervisor fixtures enforce one invocation per tick, explicit stopped arming, one recovery charge per entry and deadline priority over a late fresh scan.
parked_advisory33|Direction advice while parked|The tests compare open floor with a trapped robot and unusable input. They check how much room a turn needs.|Parked advisory fixtures exercise obstacle-free and trapped cases, input validation, turn reserve and rotation clearance.
pivot_v2|Clearance while turning in place|In the sample corridor the robot fits forward but can hit a wall while turning. The tests include the corners and edges of scan sectors.|The pivot geometry fixtures check swept radius and margin, sector-edge intersections, rear evidence and the difference between forward and rotation clearance.
predictive_v2|Looking one step ahead|The tests compare an open doorway with missing evidence. Looking ahead cannot create a new route without evidence.|Predictive fixtures preserve the existing admissible route set, verify missing-evidence handling and keep a verified doorway usable.
recent_v2|Preferring a recent clear direction|The tests rotate and move a fake robot, then check what its old route looks like from the new position. Preferences yield to fresh faults.|Recent-direction fixtures update bearings through yaw, keep standstill neutral and gate every preference on verified exit and current fault state.
recovery_v2|Leaving a failed route in V2|The tests compare the next turn after returning to a failed route. Losing the sensor still stops the recovery.|The recovery policy tests bias away from a recent failed departure and preserve sensor-loss latching under recovery.
recovery_v36|Searching more finely after a failed turn|When the first turn fails, a fixture adds finer angle choices. Nearby choices and vetoes still use the original safety checks.|V3.6 recovery fixtures check finer probes, angular wrap, exact projection after veto and tie-breaking without changing the vetoed result.
replay33|Navigation replay validation|The tests feed incomplete, unordered and malformed replay lines into the reader. A gap can keep pose visible while it interrupts coverage credit.|Replay validation fixtures enforce increasing sequences, strict numeric types and unknown-range retention, while separating pose reconstruction from coverage.
roam|Limits on a roaming trial|The fixtures cancel before the first move, let a scan expire and leave the robot unable to find an exit. Unready profiles must stay disabled.|Roam checks enforce cancellation before drive, no automatic rearm, close-wall slowdown, bounded exit search and commissioning gates.
rooms_v2|How virtual rooms produce scans|The generated rooms contain partitions, boxes and a thin leg. The tests compare their scans as the sensor turns or another object hides them.|Room fixtures verify clockwise binning, mount rotation, occlusion, sector-edge hits and repeatable seeded noise.
scan_lesson|What happens after a missing scan|One missed scan pauses the simulated robot until a fresh check while stopped. Five misses reach the failure cutoff.|The lesson fixtures show a transient hold followed by stationary assessment and verify that fresh registration cannot override the five-sweep deadline.
score_v2|Measuring modeled floor and body gaps|The fixtures measure around a rotated body and obstacle and exclude floor behind a gap too narrow to enter.|Scoring fixtures check asymmetric body clearance, Euclidean obstacle distance, rotated separating axes and reachable coverage floods.
simulation|Simulated wall and scan cases|The tests try wall hits, missing readings and the end of a wall. They check the model’s 1–2 cm tire gap and whether it stops without turning.|Offline simulation exercises finite returns, explicit unknown sectors, modeled 1–2 cm tire clearance and stop-at-wall-end behavior without a pivot.
straight_escape|Whether a straight exit fits|The tests place an obstacle close to the exit and change the age of the reading. Old evidence and little edge room rule out the path.|Fixtures evaluate straight escape against contact or margin, require current observation and reject unsupported pivoting at the end.
travel32|Comparing estimated travel with test motion|The tests move through known poses and remove part of a scan. Offline gap options must leave the other fault checks intact.|Travel fixtures check angular wrap, median and final pose, map interruption on missing sectors and rejecting study-only options for live capture.
v3|Floor actually reached in V3|The simulator can see floor without its brush crossing it. The tests separate size of the chassis and brush and check target choices when coverage slows.|V3 fixtures distinguish observed and covered cells, vary brush width and low-gain patch selection, and check dropout braking and timeouts.
v31|Position and coverage in V3.1|A sample pocket has a known pose. The tests compare it with the estimate and check that bend exits need new evidence.|V3.1 fixtures compare known pose, connected patch reachability, fresh bend assessment and startup cancellation or dropout.
v34|Comparing the V3.4 planning changes|The paired runs share the same budget. The tests isolate the chosen change and keep the usual forward veto and colored floor score.|V3.4 ablation fixtures enforce shared budgets and unchanged guard behavior, and verify initial registration rejection and score masks in the video.
v36_integration|V3.6 planner in the full simulator|The tests select V3.6 and cancel during a queued turn. Failed initial alignment and stale scans must leave the simulated robot stopped.|The integration fixtures exercise policy routing, corner metrics, registration gating and pending-command drainage on stale data or turn cancellation.

[Replay and timing]
comparison_video|Showing the exact point two runs differ|The tests keep a shared clock through the first difference. Once a replay finishes, its final score and picture stay fixed.|Fixtures validate both traces through Stop, sample the exact divergence turn, and preserve the final rendered score during the four-second hold.
delay_v2|Accounting for queued commands|The simulation checks early motion and late feedback. At the timer, the test waits to see all pending commands leave the queue.|The V2 delayed-response fixtures check the worst-case initial budget, minimum observation delay, dropout latching and queue drainage after the deadline.
fault_study|Comparing behavior under identical faults|Every policy gets the same twelve schedules. The tests count idle gaps and early failure instead of calling any stopped trial a pass.|The fixtures hold the schedule matrix fixed, require stationary reassessment after transient faults and score trace gaps independently of terminal state.
robustness_v2|Stress cases start fairly|The compared runs start with the same scan and use different motion behavior. A pending request counts as ongoing activity.|Robustness fixtures pair initial observations, cover delayed dropout faults and distinguish queued commands from standstill.
timing_study|Measuring processing time fairly|A fixed clock checks how the study groups fast and slow cases. The measurements must leave the replay and its result the same.|Timing fixtures verify nearest-rank summaries, strict and inclusive deadline calculations, restoration after instrumentation errors and trace invariance.

[Stopped observations]
build_sensor_check|Packaging a reproducible check|The tests build the same package twice and compare the bytes. Help and option checks use an isolated copy without a real feed.|Package fixtures ensure a fixed source closure, deterministic bytes, platform-normalized text and an isolated help and probe path.
floor_check|Floor readiness while stopped|The fake robot loses its calibration, reference or owner during the check. A clear sample stays a report of what was seen.|The stopped check fixtures reject pending motion and missing identity, distinguish lost references from missing axes and preserve other unresolved faults.
network33|Checking a private setup file on the PC|The tests write fake profiles away from the source tree. They check that invalid input and repeated use leave files alone.|Configuration fixtures validate escaping and destination ancestry, preserve existing files and check that credentials stay out of console output.
passive_preflight|Keeping partial stopped sensor evidence|The tests preserve a usable image or scan if the next one fails. Good data still leaves the system on HOLD.|Passive report fixtures anchor source timestamps, account for duplicates and timeouts and enforce fixed read-only sampling and cancellation.
sensor_check|Summarizing stopped sensor evidence|The tests share one timer across checks and cancel between readers. An earlier usable result remains visible if a later reader fails.|Report tests bound trust setup and requests, preserve earlier aggregate LiDAR evidence and check cancellation before any new transport opens.
shadow|Reading scans without commanding motion|The tests send bytes without a complete scan and remove feedback. The report must show the fault without inventing movement.|Shadow fixtures check sensor freshness and fault encoding, separate observation from movement APIs and preserve fault and replay records.
shared_stationary|A stopped cache can still be stale|The tests delay cached readings or give the sampler the wrong owner. They check that the first time limit still applies.|Shared cache fixtures enforce initial identity and bounded receipt age, including one exact-record exchange through an isolated local socket.
stationary_shadow|Stopped observation startup and cleanup|The test tries to start without valid permission and cancels during cleanup. An old cached scan cannot keep the check open.|Stationary shadow fixtures check profile type, reader construction gates, absolute cache deadline and safe cleanup after cancellation.
stationary_timing|Deadline for a stopped sensor window|The sample clock advances past the cutoff on the first or last request. The tests check that only fresh stopped readings appear in the report.|Fixtures clip socket requests to an absolute deadline, reject expired requests and retain final bracket checks when observing accepted samples.
"""


NATIVE = """
robot_control/check_offline.py|Maintained offline suite|The runner starts the Python tests, three Node browser scripts and five C++ programs on the computer, then runs the protocol checker.|The driver sequences unittest discovery, three Node fixtures, five host C++ executables and the cross-language Stop protocol check. Board firmware compilation is separate.
robot_control/argus_avoidance/tests/controller33_check.js|V33 browser control checks|A fake browser and a fake controller exchange messages. The script checks how the page behaves while it waits for a result or loses permission.|Node loads the controller JavaScript in a synthetic document and validates the UI state and request handling against a fake transport.
robot_control/argus_avoidance/tests/controller33_stop_check.js|V33 browser Stop checks|The fake page receives missing or bad Stop replies and interrupts a gesture or neutral drive. It checks what the page can confirm.|The Node fixture schedules deferred responses and detects ambiguous Stop outcomes during an interrupted gesture or neutral-drive request.
robot_control/firmware/esp32_wifi_controlcam_auto/tests/browser_check.js|ESP32 browser session checks|A fake page changes its manual session while requests are still waiting. The test checks that the older page state loses control.|The Node fixture supplies simulated DOM elements and deferred transport, and checks stale session behavior in the ESP32 browser program.
robot_control/firmware/esp32_wifi_controlcam_auto/tests/host_check.cpp|ESP32 controller on a PC|The program replaces the board and network interfaces with test doubles so it can check how the main ESP32 program handles control state.|Host C++ compiles the ESP32 controller with Arduino, web and Wi-Fi stubs and exercises its state and handler logic without a board.
robot_control/firmware/esp32_wifi_controlcam_auto/tests/phone_start_check.cpp|ESP32 phone Start fixture|This PC fixture checks the program's phone Start behavior without sending a command to the robot.|This standalone ESP32 host fixture checks the phone Start path. The maintained offline driver does not list this executable.
robot_control/firmware/esp32_wifi_controlcam_auto/tests/stubs/Arduino.h|Arduino functions for ESP32 host checks|This fixture gives PC tests stand-ins for board functions used by the ESP32 program.|The Arduino stub supplies host implementations needed to compile and isolate the ESP32 fixture.
robot_control/firmware/esp32_wifi_controlcam_auto/tests/stubs/WebServer.h|Fake ESP32 web server|The test uses a stand-in for the board web server. It can inspect responses without starting the board.|The WebServer stub provides the request and response interface used by the host controller checks.
robot_control/firmware/esp32_wifi_controlcam_auto/tests/stubs/WiFi.h|Fake ESP32 Wi-Fi interface|The tests use this stand-in to exercise controller network state while the PC does the checking.|The Wi-Fi stub satisfies the host fixture's networking interface without a physical radio.
robot_control/firmware/esp32_wifi_controlcam_auto/tests/stubs/config.h|ESP32 test configuration|The host build uses this test configuration when it checks the ESP32 program.|The host configuration stub supplies fixture values to compile the ESP32 controller.
robot_control/firmware/mega/ArgusMega33/tests/check_stop_link.py|Cross-language Stop protocol cases|A Python test sender and a virtual Mega exchange bytes on the computer. Cases compare the receiver's Stop replies and target state.|The protocol checker drives a host sketch fixture with controlled time and byte input to compare Stop acknowledgements and receiver targets across cases.
robot_control/firmware/mega/ArgusMega33/tests/host_check.cpp|V33 Mega protocol on a PC|The program checks small messages with a computer-based version of the motor-board protocol. It can observe replies and target state in the test.|Host C++ exercises ArgusMega33 protocol logic without running firmware on a board.
robot_control/firmware/mega/ArgusMega33/tests/sketch_check.cpp|V33 Mega sketch with test doubles|The test steps through the sketch on the PC and observes whether its modeled motor state stops or moves as expected.|The test compiles the sketch with host stubs, advances its clock and inspects the expected moving and stopped states.
robot_control/firmware/mega/ArgusMega33/tests/sketch_fixture.cpp|Virtual V33 Mega receiver|The protocol checker sends this fixture timed messages and reads the resulting modeled board state.|The fixture turns timestamped byte input into sketch loop calls and reports state to the cross-language protocol checker.
robot_control/firmware/mega/ArgusMega33/tests/stubs/AccelStepper.h|V33 Mega test motor interface|The sketch uses this stand-in for the stepper interface when the PC tests movement requests.|The host AccelStepper stub isolates the V33 sketch and allows fixtures to inspect requested motor state.
robot_control/firmware/mega/ArgusMega33/tests/stubs/EEPROM.h|V33 Mega test memory|The sketch can use this stand-in for saved board settings while it runs on a PC.|The EEPROM stub supplies an in-process interface for host sketch checks.
robot_control/firmware/mega/tests/host_check.cpp|Earlier Mega serial check|This PC program supplies test serial input to the earlier Mega sketch and checks its results.|The earlier Mega host fixture feeds serial strings through the sketch and inspects state with the stub motor interface.
robot_control/firmware/mega/tests/ramp_check.cpp|Earlier Mega speed ramp|The PC check varies requested speed and looks at how the earlier firmware changes the modeled motor rate.|The older Mega ramp fixture compares requested speeds against the sketch's simulated output trajectory.
robot_control/firmware/mega/tests/stubs/AccelStepper.h|Earlier Mega test motor interface|This stand-in lets the older Mega checks inspect the requested motor changes on a computer.|The earlier Mega host tests use this stepper stub in place of board motor control.
"""

def described_modules():
    result = {}
    versions = {"v3": "3", "v31": "3.1", "live32": "3.2", "travel32": "3.2",
                "v34": "3.4", "v36_integration": "3.6", "landing_v37": "3.7"}
    for line in PYTHON_NOTES.strip().splitlines():
        if not line.strip():
            continue
        if line.startswith("["):
            subsystem = line[1:-1]
            continue
        key, title, student, engineering = line.split("|")
        version = versions.get(key)
        if not version and key.endswith("33"):
            version = "3.3"
        if not version:
            match = re.search(r"_v(2|21|22|36)$", key)
            if match:
                digits = match[1]
                version = ".".join(digits)
        result[key] = (title, subsystem, version, student, engineering)
    for line in NATIVE.strip().splitlines():
        path, title, student, engineering = line.split("|")
        if path.endswith("check_offline.py"):
            subsystem = "Offline test runner"
        elif path.endswith(".js"):
            subsystem = "Browser"
        elif "/esp32_" in path:
            subsystem = "ESP32 firmware"
        else:
            subsystem = "Mega firmware"
        version = "3.3" if "33" in path else None
        result[path] = (title, subsystem, version, student, engineering)
    return result


# Additional Python modules whose names are shared across several test families.
PYTHON_NOTES += """
[LiDAR and mapping]
live32|Using a current scan match|The test changes the sensor session during a comparison or makes the reference too old. A quick answer still needs fresh input.|V3.2 live-registration fixtures discard epoch changes, lost references, aged measurements and conflicting fits without reusing an expired sample.
"""

DESCRIPTIONS = described_modules()
STUDIES = [
    {
        "id": "school-offline", "date": "2026-12-30", "title": "School offline software checks",
        "student": "Windows passed 1,100 named Python tests and skipped 15 that need Linux features. All 15 passed on Linux with test data, giving 1,115 distinct passes. Three simulated browser checks, five PC C++ programs and 64 Stop and message cases passed too. The first Windows run timed out around a simulated Stop reply. The team put that test on a controlled clock and added an exact-deadline check before the successful retry. These checks leave physical stopping unknown.",
        "engineering": "At the school revision, Windows unittest discovery recorded 1,100 passes and 15 platform skips. Linux separately passed those 15 exact test IDs with virtual inputs, giving 1,115 distinct Python passes. Three Node browser fixtures, five host C++ executables and 64 Stop protocol cases passed. An earlier simulated Stop timeout prompted a controlled test clock and an exact-deadline assertion before the single successful retry. The evidence measures software behavior only, so physical stopping remains unknown.",
        "ref": SCHOOL_REF, "path": "robot_control/check_offline.py",
        "result": {"status": "passed", "pythonDistinct": 1115, "windowsPasses": 1100,
                   "windowsPlatformSkips": 15, "linuxPassedSameIds": 15,
                   "nodePrograms": 3, "hostPrograms": 5, "stopProtocolCases": 64,
                   "physicalStopping": "unverified"},
    },
    {
        "id": "phase-1-unit", "date": "2026-12-30", "title": "Phase 1 named regression checks",
        "student": "The final Phase 1 release passed all 115 named checks across 11 Windows test files. It shares 101 test names with the earlier school run. A test could pass by proving that the old controller still can send a drive after Stop. The separate comparison used 88 schedules for each version and counted 6,358 events. Those figures describe simulated receiver targets. We still do not know the real wheels' stopping time.",
        "engineering": "The final Phase 1 release ran 115 passing named checks across 11 selected modules, with 101 exact test IDs also in the earlier school run. Reproducing an unsafe baseline behavior can satisfy a regression assertion. The paired experiment separately ran 88 schedules per variant and recorded 6,358 events. Receiver targets on the imposed clock do not establish physical stopping time.",
        "ref": REF, "path": "robot_control/argus_avoidance/tests/test_straight_stop_study.py",
        "result": {"status": "passed", "pythonDistinct": 115, "matchedSchoolIds": 101,
                   "selectedModules": 11, "pairedSchedules": 88, "orderedEvents": 6358,
                   "physicalStopping": "unverified"},
    },
    {
        "id": "phase-1-paired", "date": "2026-12-30", "title": "Phase 1 paired Stop experiment",
        "student": "Both versions faced the same 88 schedules. The original blocked a new drive in 8/15 cancellation checks and the candidate in 15/15. A missing Stop confirmation kept the controls visibly locked in 5/6 and 6/6. Both refused old readings with new labels in 0/2 checks. A zero target leaves wheel stopping time unknown.",
        "engineering": "The 88 imposed schedules per variant score cancellation at 8/15 unchanged and 15/15 candidate, and visible lockout after unconfirmed Stop at 5/6 and 6/6. Refusal of relabeled scans remains 0/2 for both. An observed zero target in the fake receiver establishes no physical cessation time.",
        "ref": REF, "path": "robot_control/argus_avoidance/results/2026-12-30-phase-1/README.md",
        "result": {"status": "mixed", "cancellation": {"unchanged": [8, 15], "candidate": [15, 15]},
                   "confirmation": {"unchanged": [5, 6], "candidate": [6, 6]},
                   "relabeledInputsRefused": {"unchanged": [0, 2], "candidate": [0, 2]},
                   "physicalStopping": "unverified"},
    },
    {
        "id": "tracking-reserved", "date": "2026-12-30", "title": "Tracking on reserved synthetic pictures",
        "student": "The grid selector added 394 fits between neighboring pictures in the reserved challenge set. On repeated patterns, 52 extra fits missed the known shift by more than 0.5 px. The grid also lost 45 accurate fits before scene cuts in the separate recipe set. The project kept the grid in offline experiments.",
        "engineering": "On the reserved synthetic challenge set, the grid added 394 adjacent fits. In the periodic scenes, 52 grid-only fits exceeded 0.5 px error. Separately it lost 45 accurate recipe fits before cuts. Those errors and losses keep the candidate offline.",
        "ref": SCHOOL_REF, "path": "robot_control/argus_avoidance/results/2026-12-30-tracking/README.md",
        "result": {"status": "mixed", "gridOnlyChallengeFits": 394, "gridOnlyChallengeErrorsOverHalfPx": 52,
                   "accurateRecipeFitsLost": 45},
    },
]


if __name__ == "__main__":
    main()
