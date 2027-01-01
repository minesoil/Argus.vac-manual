"""Recreate the scan alignment tables from data blobs in the pinned code tree."""
import argparse
import csv
from hashlib import sha1
import io
import json
from pathlib import Path

from tests_index import DATA, REF, git, tree

FOLDER = "robot_control/argus_avoidance/results/2026-12-28-registration/"
RESULT = DATA / "sweep-fit.json"


def check(value, message):
    if not value:
        raise ValueError(message)


def derive(repo):
    blobs = tree(repo, REF)
    pins = {e["path"]: e["blob"] for e in json.loads((DATA / "code.json").read_bytes())["files"]}
    sources = {}

    def original(name):
        path = FOLDER + name
        oid = blobs[path]
        check(oid == pins[path], "Unexpected source revision")
        data = git(repo, "cat-file", "blob", oid)
        check(sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest() == oid,
              "Git object identity mismatch")
        sources[name] = oid
        return data

    matrix = json.loads(original("matrix.json"))
    motions = {r["scenario"]: r["known_step_mm_deg"] for r in matrix["cases"]}
    rows = []
    details = {k + "_" + col for k in ("strict", "study")
               for col in ("matched", "outside", "false_motion", "worst_mm", "worst_deg",
                           "p50_mm", "p50_deg", "p95_mm", "p95_deg")}
    columns = {"room", "trial", "truth", "noise_mm", "pairs", "both", "neither", "strict_only", "study_only"} | details
    for row in csv.DictReader(io.StringIO(original("matrix.csv").decode("utf-8-sig"))):
        check(set(row) == columns, "Unexpected scan alignment columns")
        check(row["room"] in {"lounge", "doorway", "dining"} and row["truth"] in {"motion", "stationary"}
              and (row["trial"] in motions or row["trial"] == "shared"), "Unexpected scan alignment condition")
        record = {}
        for key, value in row.items():
            if key in {"room", "trial", "truth"}:
                record[key] = value
            elif value == "":
                record[key] = None
            else:
                record[key] = float(value) if "." in value else int(value)
        for fit in ("strict", "study"):
            check(record[fit + "_matched"] == record["both"] + record[fit + "_only"], "Paired matches differ")
            check(not record[fit + "_outside"], "Review the error limits")
            check((record[fit + "_worst_mm"] is None) == (not record[fit + "_matched"]), "Missing error flag")
        check(record["pairs"] == sum(record[k] for k in ("both", "strict_only", "study_only", "neither")),
              "Unaccounted pairs")
        rows.append(record)

    check(len(rows) == 93 and len(motions) == 6, "Expected the reviewed room and motion matrix")
    check([sum(r[k] for r in rows) for k in ("pairs", "both", "strict_only", "study_only", "neither")]
          == [597, 552, 5, 16, 24], "Mismatch with published pair totals")
    check(sum(r["pairs"] for r in rows if r["truth"] == "stationary") == 291, "Stationary pair count")
    check(sum(r["pairs"] for r in rows if r["truth"] == "motion") == 306, "Motion pair count")
    mirrors = {}
    for r in json.loads(original("mirrors.json"))["rooms"]:
        check(len(r["cases"]) == r["verification"]["verified"] == 87, "Unverified reflection")
        mirrors[r["room"]] = {}
        for fit in ("strict", "study"):
            diff = sum(c["modes"][fit]["outcome"] in ("original_only", "reflected_only") for c in r["cases"])
            check(diff == r["totals"][fit]["asymmetry"], "Incorrect reflection total")
            mirrors[r["room"]][fit] = diff
    check([sum(r[k] for r in mirrors.values()) for k in ("strict","study")] == [10, 11], "Reflection totals")

    runs = {}
    for name, source in (("original","edges-known.json"), ("repeat","edges-held.json")):
        study = json.loads(original(source))
        check(study["iterations"] == 12 and study["damping"] is False, "Different solver settings")
        variants = {}
        for fit in ("baseline", "symmetric_edges", "residual_ties", "symmetric_edges_and_residual_ties"):
            trial = study["variants"][fit]
            stats = trial["matrix"]
            check(stats["fits"] == 597 and trial["mirrors"]["fits"] == 522, "Different study size")
            check(stats["accepted_outside_truth_limit"] == 0, "Recheck truth limits")
            check(stats["matches"] + stats["lost_vs_baseline"] - stats["gained_vs_baseline"]
                  == study["variants"]["baseline"]["matrix"]["matches"], "Unmatched gains or losses")
            changes = {k: stats[k] for k in ("matches", "stationary_matches", "lost_vs_baseline",
                                              "gained_vs_baseline", "false_stationary_movement")}
            changes["disagreements"] = sum(r["asymmetry"] for r in trial["mirrors"]["by_room"].values())
            shared = stats["commonly_accepted"]
            changes["shared"] = shared["pairs"]
            for which in ("baseline", "variant"):
                changes[which + "_p95"] = [shared[which][metric]["p95"]
                    for metric in ("translation_error_mm", "yaw_error_deg")]
            variants[fit] = changes
        runs[name] = {"variants": variants, "seeds": study["matrix_seeds"], "reflection_seed": study["mirror_seed"]}
    return {"ref": REF, "sources": sources, "motions": motions, "groups": rows, "mirrors": mirrors,
            "runs": runs, "limits": matrix["accepted_truth_error_limit_mm_deg"],
            "stationary_flags": matrix["stationary_false_motion_limit_mm_deg"]}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("repository", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    payload = (json.dumps(derive(args.repository), sort_keys=True, allow_nan=False,
                          separators=(",", ":")) + "\n").encode("utf-8")
    if args.check:
        check(RESULT.read_bytes() == payload, "Unreviewed alignment changes")
    else:
        RESULT.write_bytes(payload)
    print("Verified five pinned inputs, 93 result groups, 261 reflections and eight edge comparisons.")
