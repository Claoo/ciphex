"""Read-only integration probe against the existing aeVea Studio CDTD consumer.

Writes proposal/evidence files only beside this script; does not modify Studio
or the game. The generated registry is a design fixture, not an accepted catalog.
Run with python -B design/cdtd-graphics-v6/probe.py --studio-root E:/Projects/aeVea-Studio
"""
import argparse
import hashlib
import json
import sys
from copy import deepcopy
from pathlib import Path

sys.dont_write_bytecode = True
REVISION = "8d1f43050cbda666a6926fc4ce7b92f39195eefb"
SHA256 = "927c712683f422d0ace2acec3388d7ec28516608b5252f8ddb9a17d94bc9ab06"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--studio-root", type=Path, required=True)
    args = parser.parse_args()
    studio = args.studio_root.resolve()
    output = Path(__file__).resolve().parent
    repo = output.parent.parent
    sys.path.insert(0, str(studio))
    from studio.graph import Graph, read_json
    from studio.project_space import ProjectSpace

    # Explicit fixture anchors: stable if this fixture is run again.
    specs = [
        ("catalog:ciphex", "catalog", 2),
        ("asset:turret", "asset", 4),
        ("part:turret/base", "part", 5),
        ("part:turret/head", "part", 6),
        ("part:turret/barrel", "part", 7),
        ("part:turret/emitter", "part", 8),
        ("view:turret/strategy", "representation", 9),
        ("view:turret/board", "representation", 10),
        ("view:turret/focus", "representation", 11),
        ("motion:turret/fire", "animation", 12),
        ("rule:shared-defence", "rule", 13),
        ("ref:shared-node", "reference", 14),
        ("asset:shield", "asset", 15),
        ("motion:shield/impact", "animation", 16),
        ("asset:fragment/U", "asset", 17),
        ("part:fragment/U/left", "part", 18),
        ("part:fragment/U/base", "part", 19),
        ("part:fragment/U/right", "part", 20),
        ("view:fragment/U/strategy", "representation", 21),
        ("view:fragment/U/board", "representation", 22),
        ("motion:fragment/U/insert", "animation", 23),
        ("rule:fragment-bits", "rule", 24),
        ("ref:fragment/U", "reference", 25),
        ("scene:fragment-panel", "scene", 26),
    ]
    nodes = [{"id": key, "kind": kind, "cell": str(anchor),
              "status": "proposed-fixture"} for key, kind, anchor in specs]
    lookup = {node["id"]: node for node in nodes}
    references = {
        "rule:shared-defence": "ranked/public/rules.mjs",
        "rule:fragment-bits": "ranked/public/rules.mjs",
        "ref:shared-node": "design/shared-defence-v3/shared-node-v3.png",
        "ref:fragment/U": "design/fragments-and-renderer-v5/01-u-fragment.png",
    }
    for key, relative in references.items():
        lookup[key].update(path=relative, observedSha256=hashlib.sha256((repo / relative).read_bytes()).hexdigest())
    for key, bit, slot in [("left", 10, 0), ("base", 11, 1), ("right", 12, 2)]:
        lookup[f"part:fragment/U/{key}"].update(bit=bit, slot=slot)
    edges = []

    def edge(source, relation, *targets):
        edges.extend({"from": source, "relation": relation, "to": target} for target in targets)

    edge("catalog:ciphex", "includes", "asset:turret", "asset:shield", "asset:fragment/U", "scene:fragment-panel")
    edge("asset:turret", "contains", *[f"part:turret/{p}" for p in ("base", "head", "barrel", "emitter")])
    edge("asset:turret", "has-representation", *[f"view:turret/{p}" for p in ("strategy", "board", "focus")])
    edge("asset:turret", "has-animation", "motion:turret/fire")
    edge("asset:turret", "governed-by", "rule:shared-defence")
    edge("asset:turret", "visual-reference", "ref:shared-node")
    edge("motion:turret/fire", "animates", "part:turret/head", "part:turret/barrel", "part:turret/emitter")
    edge("asset:shield", "governed-by", "rule:shared-defence")
    edge("asset:shield", "has-animation", "motion:shield/impact")
    edge("asset:fragment/U", "contains", *[f"part:fragment/U/{p}" for p in ("left", "base", "right")])
    edge("asset:fragment/U", "has-representation", "view:fragment/U/strategy", "view:fragment/U/board")
    edge("asset:fragment/U", "has-animation", "motion:fragment/U/insert")
    edge("asset:fragment/U", "governed-by", "rule:fragment-bits")
    edge("asset:fragment/U", "visual-reference", "ref:fragment/U")
    edge("motion:fragment/U/insert", "animates", "part:fragment/U/left", "part:fragment/U/base", "part:fragment/U/right")
    edge("scene:fragment-panel", "uses", "asset:fragment/U")
    registry = {"schema": 1, "status": "proposed-fixture", "cdtd": {
        "purtator": "projects/universul-aevea/purtator-pov-n2.json", "revizie": REVISION,
        "sha256": SHA256, "varianta": "POV", "N": 2, "nivel": "L2"
    }, "nodes": nodes, "edges": edges}
    transport = read_json(studio / "memorie/studio.json")["transport"]

    def space(data):
        return ProjectSpace(studio, data, Graph(data), REVISION, transport)

    actual = space(registry)
    summary = actual.summary()  # Validates every relation on the real carrier.
    negative = {}
    for case in ("duplicate-anchor", "wrong-carrier-hash"):
        broken = deepcopy(registry)
        if case == "duplicate-anchor":
            broken["nodes"][1]["cell"] = broken["nodes"][0]["cell"]
        else:
            broken["cdtd"]["sha256"] = "0" * 64
        try:
            space(broken)
        except ValueError as error:
            negative[case] = str(error)
        else:
            raise AssertionError(f"Consumer accepted invalid fixture: {case}")
    evidence = {"scope": "Registry/carrier compatibility only; no renderer or gameplay integration tested",
                "consumer": str(studio / "studio/project_space.py"),
                "consumerSha256": hashlib.sha256((studio / "studio/project_space.py").read_bytes()).hexdigest(),
                "summary": summary, "negativeChecks": negative,
                "routes": {"turretToEmitter": actual.route("asset:turret", "part:turret/emitter"),
                           "panelToFragmentRule": actual.route("scene:fragment-panel", "rule:fragment-bits")}}
    for name, data in [("registry.proposed.json", registry), ("probe-evidence.json", evidence)]:
        (output / name).write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"records": summary["fise_ancorate"], "relations": summary["relatii_cu_traseu"],
                      "negativeChecksRejected": list(negative), "output": str(output)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
