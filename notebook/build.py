"""Build the static notebook from reviewed material in this manual checkout only."""
from argparse import ArgumentParser
from collections import Counter
from datetime import date
from difflib import SequenceMatcher
from hashlib import sha1, sha256
import json
from pathlib import Path, PurePosixPath
import re
import subprocess
import sys

SITE = Path(__file__).resolve().parents[1]
BOOK = SITE / "notebook"
BASE = "08eda37a1e70f3d0b579f4c3f9f590029a504247"
PIN = "f540342e9166f810101a5b223c3ace24ba8f6955"
STAMP = "2027-01-02"
GENERATED = {"catalog.json", "notebook/registry.json", "notebook/edition-report.json"}
TOKEN = re.compile(r"\{([a-z][a-z0-9_]*)\}")
UNIT = r"(?:mm/s²|mm/s|cm/s|m/s²|m/s|mm|cm|km|m²|m|px|ms|μs|µs|ns|s|Hz|KB|MB|rpm|kg|g|V|A|W|°|%)(?!\w)"
NUMBER = re.compile(r"(?<![\w.])(?:[+−-])?\d+(?:[.,:/]\d+)*(?:\s*" + UNIT + r")?", re.I)
LOOSE_UNIT = re.compile(r"\}\s*" + UNIT)
KEY = re.compile(r"[a-z][a-z0-9-]{1,70}")
SENSITIVE = re.compile(r"(?i)(?:file://|[a-z]:[\\/]|[/\\](?:users|home)[/\\]|"
                       r"\b(?:192\.168\.|10\.\d+\.\d+\.|127\.0\.0\.|169\.254\.)|"
                       r"\S+@\S+\.\w+|gh[pousr]_[\w-]{18,}|BEGIN [A-Z ]*PRIVATE KEY|"
                       r"(?:password|ssid|bearer|api[_-]?key)\s*[:=]\s*\S+|<\s*(?:script|iframe|object|embed|form)\b)")
VIEWS = {"straight-stop","manual-stop","braking-feedback","morning-scan-alignment","camera-recovery",
         "camera-repeated-patterns","scan-timing","sensor-agreement","virtual-route","hidden-post",
         "missing-scan","policy-replay","toy-stop","brush-width","layout","sweep-fit","stop-distance"}


class CheckError(ValueError):
    pass


def require(condition, why):
    if not condition:
        raise CheckError(why)


def clean(path):
    require(isinstance(path, str) and path and not any(c in path for c in "\\:\x00\r\n")
            and not path.startswith("/") and all(k not in ("", ".", "..", ".git") for k in path.split("/")),
            "Unsafe relative path")
    p = SITE / path
    require(p.resolve().is_relative_to(SITE) and not p.is_symlink(), "Path leaves the project")
    return p


def load(path):
    def distinct(pairs):
        obj = dict(pairs)
        require(len(obj) == len(pairs), "Duplicate JSON field")
        return obj
    return json.loads(clean(path).read_text(encoding="utf-8-sig"), object_pairs_hook=distinct)


def render(value, indent=None):
    compact = (",", ":") if indent is None else None
    return (json.dumps(value, sort_keys=True, ensure_ascii=False, allow_nan=False, separators=compact, indent=indent) + "\n").encode("utf-8")


def digest(value):
    return sha256(render(value)).hexdigest()


def validate_public(value, label):
    require(not SENSITIVE.search(json.dumps(value, ensure_ascii=False)), label + " contains an unsafe field")


def paired(record, label, *, facts=None, min_len=24):
    require(type(record) == dict, label + " must be a paired object")
    facts = {} if facts is None else facts
    require(type(facts) == dict and all(isinstance(v, str) and v.strip() for v in facts.values()), label + " invalid facts")
    prose = []
    for level in ("student", "engineering"):
        body = record.get(level)
        tag = label + " / " + level
        require(isinstance(body, str) and len(body.strip()) >= min_len, tag + " missing reading")
        require(not re.search(r"\b(?:todo|lorem ipsum|tbd|coming soon|fixme|placeholder text)\b", body, re.I), tag + " contains filler")
        require(set(TOKEN.findall(body)) == set(facts), tag + " missing or unknown fact")
        require(not LOOSE_UNIT.search(body), tag + " put the unit in the shared fact")
        plain = TOKEN.sub("", body)
        require(not re.search(r"[{}]", plain), tag + " malformed fact")
        prose.append(" ".join(body.casefold().split()))
    words = [re.findall(r"\w+", s) for s in prose]
    similarity = SequenceMatcher(None, words[0], words[1], autojunk=False).ratio()
    require(similarity < .9, label + " copied or near-identical reading")
    numbers = [Counter(re.sub(r"\s+", "", value) for value in NUMBER.findall(TOKEN.sub("", s))) for s in prose]
    require(numbers[0] == numbers[1], label + " number or unit mismatch")


def check_topic(t, filename):
    validate_public(t, filename)
    key = t["id"]
    require(KEY.fullmatch(key) and filename == "notebook/topics/" + key + ".json", "Topic ID differs from filename")
    require(t["area"] in {"build", "history", "simulations"} and t["kind"].strip(), key + " needs an area and evidence type")
    date.fromisoformat(t["date"])
    require(t["title"].strip() and t["tags"] and t["links"] and t["sections"], key + " needs a title, tags, source and sections")
    require(not t.get("view") or t["view"] == key and key in VIEWS, key + " unknown interactive view")
    if t.get("view"):
        paired(t["help"], key + " control instructions")
        expected = None if key in {"scan-timing", "toy-stop", "stop-distance"} else "notebook/data/" + key + ".json"
        require(t.get("dataset") == expected, key + " missing or mismatched viewer data")
    else:
        require(not t.get("dataset"), key + " unexpected dataset")
    if t.get("view") == "stop-distance":
        traces = {k:"robot_control/navigation-v31/stop-study/" + k + ".json"
                  for k in ("timer","lag","obstacle","blocked")}
        linked = {l["target"] for l in t["links"]}
        require(t.get("inputs") == traces and all("file:" + path in linked for path in traces.values()),
                key + " needs the four exact movie inputs")
        require(all("file:robot_control/navigation-v31/stop-study/Argus-Stop-" + v + ".mp4" in linked for v in ("1","2")),
                key + " needs both films")
    else:
        require("inputs" not in t, key + " unexpected extra data")
    ids = set()
    for section in t["sections"]:
        sid = section["id"]
        require(KEY.fullmatch(sid) and sid not in ids and sid not in {"experiment", "sources"}, key + " invalid or duplicate section")
        ids.add(sid)
        label = key + "/" + sid
        require(section["title"].strip() and section["severity"] in {"note","hold"}, label + " missing heading or severity")
        paired(section, label, facts=section["facts"], min_len=60)
        if "table" in section:
            table = section["table"]
            require(len(table) >= 2 and all(len(r) == len(table[0]) for r in table), label + " malformed table")
    for source in t["links"]:
        require("section" not in source or source["section"] in ids, key + " invalid source section")
    require(len(t["related"]) == len(set(t["related"])) and key not in t["related"], key + " invalid topic relation")
    return ids


def topic_proof(t, topics, code, tests):
    """Bind both readings to the exact common warnings, examples, evidence and local datasets."""
    key = t["id"]
    for other in t["related"]:
        require(other in topics, key + " missing related topic " + other)
    dependencies = {}
    if t.get("dataset"):
        dependencies[t["dataset"]] = sha256(clean(t["dataset"]).read_bytes()).hexdigest()
    for item in t["links"]:
        scheme, sep, path = item["target"].partition(":")
        require(sep and item["label"].strip() and path, key + " bad link")
        if scheme == "topic":
            require(path in topics, key + " unknown topic " + path)
        elif scheme == "file":
            require(path not in GENERATED and clean(path).is_file(), key + " missing source " + path)
            dependencies[path] = sha256(clean(path).read_bytes()).hexdigest()
        else:
            require(scheme in {"code", "root", "tests"}, key + " invalid source type")
            link = {"code":"robot_control/argus_avoidance/","root":"","tests":"robot_control/argus_avoidance/tests/"}[scheme] + path
            require(link in code and (scheme != "tests" or link in tests), key + " unpinned source " + link)
            dependencies[link] = code[link]["blob"]
    return digest([t, dependencies])


def source_names():
    """Never walk the PC or infer approval from a filename extension."""
    if (SITE / ".git").exists():
        raw = subprocess.check_output(["git", "-C", str(SITE), "ls-files", "-z", "--cached"])
        names = set(raw.decode("utf-8").split("\0")) - {""}
    else:
        names = {f["path"] for f in load("catalog.json")["files"]}
    return names | GENERATED | {"notebook/reviewed.json"}


def reader_index(ordered, films, names):
    """Stable links from each cited source back to its paired explanation."""
    guides = {}
    for topic in ordered:
        for link in topic["links"]:
            if not link["target"].startswith("file:"):
                require("primary" not in link, topic["id"] + " primary applies to local sources only")
                continue
            path = link["target"][5:]
            row = dict(topic=topic["id"], section=link.get("section",topic["sections"][0]["id"]),
                       label=link["label"], kind="evidence")
            if link.get("primary"):
                row["primary"] = True
            guides.setdefault(path,[]).append(row)
        if topic.get("dataset"):
            guides.setdefault(topic["dataset"],[]).append(dict(topic=topic["id"],section="experiment",
                                                               label=topic["title"],kind="data"))
        path = "notebook/topics/" + topic["id"] + ".json"
        guides[path] = [dict(topic=topic["id"],section=topic["sections"][0]["id"],label=topic["title"],kind="reading")]
    for m in films:
        guides.setdefault(m["path"],[]).insert(0,dict(topic=m["topic"],section="",label=m["title"],kind="movie"))
    for path, matches in guides.items():
        require(path in names, "Untracked reading input: " + path)
        require(sum(bool(m.get("primary")) for m in matches) <= 1, "Multiple primary guides for " + path)
        matches.sort(key=lambda m:(m["kind"]!="movie",not m.get("primary")))
    return guides


def manual_docs(names):
    return {p for p in names if p.endswith(".md") and (p in {"README.md","DOCUMENTS.md"} or
            p.startswith(("robot_control/","handbook/","dashboard/"))) and not p.startswith("handbook/code/")}


def catalog_entry(path):
    if path == "catalog.json":
        return {"path":path}
    data = clean(path).read_bytes()
    # git blob identity, for content selection when the tree and site versions coincide
    return {"path":path,"size":len(data),"sha":sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest()}


def emit(path, body, check):
    p = clean(path)
    if not p.exists() or p.read_bytes() != body:
        require(not check, "Stale generated file: " + path)
        p.write_bytes(body)


def generate(check=False, review=()):
    names = source_names()
    topics = {}
    for path in sorted(BOOK.joinpath("topics").glob("*.json")):
        name = path.relative_to(SITE).as_posix()
        record = load(name)
        check_topic(record, name)
        require(record["id"] not in topics, "Duplicate topic")
        topics[record["id"]] = record
        names.add(name)
    code_data, test_data = load("notebook/data/code.json"), load("notebook/data/tests.json")
    require(code_data["ref"] == test_data["ref"] == PIN, "Mismatched code revision")
    code = {v["path"]:v for v in code_data["files"]}
    tests = {v["path"]:v for v in test_data["modules"]}
    require(len(code) == len(code_data["files"]) and len(tests) == len(test_data["modules"]), "Duplicate source entry")
    for name, mod in tests.items():
        require(name in code and code[name]["blob"] == mod["blob"], "Test source drift: " + name)
        paired(mod, name)
        lines = set()
        for entry in mod["tests"]:
            require(type(entry.get("line")) is int and entry["line"] > 0 and entry["line"] not in lines,
                    "Duplicate or invalid source line in " + name)
            lines.add(entry["line"])
    for row in test_data["studies"]:
        paired(row, row["id"])
    films, commits = load("notebook/movies.json"), load("notebook/revisions.json")
    validate_public([films,commits], "Media or revision index")
    require(all(v["repo"] in {"Argus_Vac_Main_Code", "Argus.vac-manual"} and re.fullmatch("[a-f0-9]{40}",v["ref"]) for v in commits), "Bad revision")
    movie_ids = {}
    for m in films:
        path = m["path"]
        require(path.endswith(".mp4") and clean(path).is_file() and path in names and path not in movie_ids, "Missing or duplicate movie: " + path)
        require(m["topic"] in topics, "Unlinked movie: " + path)
        paired(m, path)
        times = [row[0] for row in m.get("chapters",[])]
        require(times == sorted(set(times)) and all(s >= 0 for s in times), "Invalid chapters: " + path)
        movie_ids[path] = sha256(clean(path).read_bytes()).hexdigest()
    require(set(movie_ids) == {k for k in names if k.endswith(".mp4")}, "A movie needs a reading guide")
    actual = {key:topic_proof(t,topics,code,tests) for key,t in topics.items()}
    actual["_movies"] = digest([films, movie_ids])
    actual["_tests"] = digest([test_data,load("notebook/data/test-evidence.json")])
    actual["_code"] = digest([code_data,commits])
    approved = load("notebook/reviewed.json") if (BOOK/"reviewed.json").exists() else {}
    checked = dict(approved)
    for k in review:
        require(k in actual, "Review requires an existing ID")
        checked[k] = actual[k]
    changed = sorted(k for k in set(actual) | set(checked) if actual.get(k) != checked.get(k))
    require(not changed, "Unreviewed or stale readings: " + ", ".join(changed))
    require("straight-stop" in topics and "layout" in topics and "missing-scan" in topics, "Missing home topic")
    links = {l["target"][5:] for t in topics.values() for l in t["links"] if l["target"].startswith("file:")}
    require(links <= names, "Untracked evidence dependency: " + ", ".join(sorted(links-names)))
    ordered = sorted(topics.values(),key=lambda t:(t.get("order",999), t["id"]))
    docs = manual_docs(names)
    guides = reader_index(ordered,films,names)
    require({t["view"] for t in ordered if t.get("view")} == VIEWS, "Missing reviewed viewer")
    # Only authored text and explicit guide labels supply the public search index.
    # Never mine unreviewed words from an original document.
    for path in sorted(guides):
        validate_public([path, guides[path]], "Reading index")
    families = dict(sections=sum(len(t["sections"]) for t in ordered),
                    controlGuides=sum(bool(t.get("view")) for t in ordered), movieCaptions=len(films),
                    testModules=len(tests), studyReports=len(test_data["studies"]))
    report = dict(date=STAMP, reference=PIN, topics=len(topics), sections=families["sections"],
                  pairedReadings=sum(families.values()), pairedByType=families,
                  sharedFacts=sum(len(s["facts"]) for t in ordered for s in t["sections"]),
                  evidenceLinks=sum(len(t["links"]) for t in ordered),
                  sharedTables=sum("table" in s for t in ordered for s in t["sections"]),
                  sharedExamples=sum("code" in s for t in ordered for s in t["sections"]),
                  manualDocuments=len(docs), guidedManualDocuments=len(docs & guides.keys()),
                  pendingManualDocuments=sorted(docs-guides.keys()), guidedFiles=len(guides),
                  warnings=sum(s["severity"]=="hold" for t in ordered for s in t["sections"]),
                  views=sum(bool(t.get("view")) for t in ordered), movies=len(films), modules=len(tests), studies=len(test_data["studies"]),
                  coverage={k:{"sections":[s["id"] for s in t["sections"]],"hold":[s["id"] for s in t["sections"] if s["severity"]=="hold"],"paired":True} for k,t in topics.items()})
    if review:
        emit("notebook/reviewed.json",render(checked,2),check)
    emit("notebook/edition-report.json",render(report,2),check)
    # Keep each lesson and its evidence on one revision, even if the wider catalog is missing.
    bound = set(guides) | {"notebook/data/tests.json", "notebook/data/code.json"}
    evidence = {p:catalog_entry(p) for p in sorted(bound)}
    for topic in ordered:
        for source in ([topic["dataset"]] if topic.get("dataset") else topic.get("inputs",{}).values()):
            require(source in bound and evidence[source]["size"] <= 1024*1024, "Unbound or oversized view: " + source)
    emit("notebook/registry.json",render(dict(version=2,date=STAMP,reference=PIN,topics=ordered,
                                            movies=films,commits=commits,guides=guides,
                                            evidence=list(evidence.values()))),check)
    files = [evidence.get(name) or catalog_entry(name) for name in sorted(names)]
    emit("catalog.json",render(dict(date=STAMP,ref=BASE,source="bundled site",files=files)),check)
    return {k:v for k,v in report.items() if k != "coverage"} | {"files":len(files)}


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--check", action="store_true", help="Fail on output drift, writing nothing")
    group.add_argument("--record-review", metavar="ID", nargs="+", default=[], help="Bind the named entries after paired editorial review")
    args = parser.parse_args()
    try:
        print(json.dumps(generate(args.check,args.record_review),sort_keys=True))
    except (CheckError, KeyError, ValueError, OSError, TypeError) as err:
        sys.exit("Notebook check failed: " + str(err))
