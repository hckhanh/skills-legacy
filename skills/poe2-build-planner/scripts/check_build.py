"""Read-only checks for PoE 2 Build Planner v1 JSON and ordered shared paths."""

import argparse
import json
import sys
from pathlib import Path


def require(ok, message):
    if not ok:
        raise ValueError(message)


def unique_fields(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, f"duplicate JSON key {key!r}")
        result[key] = value
    return result


def read_json(path):
    try:
        return json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=unique_fields)
    except ValueError as error:
        raise ValueError(f"{path}: {error}") from error


def uint(x):
    return type(x) is int and x >= 0


def fields(obj, path, strings, other):
    require(isinstance(obj, dict), f"{path}: expected object")
    for key, value in obj.items():
        if key in strings:
            require(isinstance(value, str), f"{path}.{key}: expected string")
        else:
            require(key in other, f"{path}.{key}: unknown v1 field")


def array(obj, key, path):
    items = obj.get(key, [])
    require(isinstance(items, list), f"{path}.{key}: expected array")
    return items


def entries(obj, key, path):
    for i, item in enumerate(array(obj, key, path)):
        if isinstance(item, str) and key != "inventory_slots":
            item = {"id": item}
        yield item, f"{path}.{key}[{i}]"


def interval(item, path):
    value = item.get("level_interval", [0, float("inf")])
    if uint(value):
        # The format permits a scalar but doesn't specify its effective range.
        print(f"{path}: check scalar level_interval={value} in the client", file=sys.stderr)
        return None
    if "level_interval" in item:
        require(isinstance(value, list) and len(value) == 2 and all(map(uint, value))
                and value[0] <= value[1], f"{path}: invalid level_interval")
    return value


def shape(build, shared):
    fields(build, "build", {"name", "author", "link", "description", "ascendancy"},
           {"passives", "skills", "inventory_slots"})
    require(build.get("name", "").strip(), "build.name: missing or blank")
    slots = {}
    for key, extra in (("passives", {"weapon_set"}), ("skills", {"support_skills"}),
                       ("inventory_slots", {"slot_x", "slot_y"})):
        for item, path in entries(build, key, "build"):
            slot = key == "inventory_slots"
            names = {"inventory_id", "unique_name"} if slot else {"id"}
            fields(item, path, names | {"additional_text"}, extra | {"level_interval"})
            identifier = item.get("inventory_id" if slot else "id", "")
            require(identifier.strip(), f"{path}: missing or blank identifier")
            span = interval(item, path)
            if slot:
                x, y = item.get("slot_x", 0), item.get("slot_y", 0)
                require(uint(x) and uint(y), f"{path}: invalid slot coordinates")
                if shared:
                    require(identifier not in {"Weapon2", "Offhand2", "Weapon3", "Offhand3"},
                            f"{path}: swap slot {identifier} in a Set I build")
                if span:
                    previous = slots.setdefault((identifier, x, y), [])
                    require(all(b < span[0] or a > span[1] for a, b in previous),
                            f"{path}: overlapping hints for {identifier} at {x},{y}")
                    previous.append(span)
            elif key == "passives":
                weapon = item.get("weapon_set", 0)
                require(uint(weapon) and weapon <= 2, f"{path}: invalid weapon_set")
                require(not shared or weapon == 0, f"{path}: expected shared passive")
            else:
                for link, where in entries(item, "support_skills", path):
                    fields(link, where, {"id", "additional_text"}, {"level_interval"})
                    require(link.get("id", "").strip(), f"{where}: missing support ID")
                    active = interval(link, where)
                    if span and active and "level_interval" in link:
                        require(span[0] <= active[0] <= active[1] <= span[1],
                                f"{where}: support interval outside parent")


def ordered_tree(build, data, character):
    """Check ordinary shared paths, with separate implicit class and Ascendancy starts."""
    asc = build.get("ascendancy")
    classes = array(data, "classes", "tree")
    matches = [i for i, c in enumerate(classes) if c["name"] == character]
    require(len(matches) == 1, f"unknown or ambiguous class {character}")
    index = matches[0]
    if asc is not None:
        choices = array(classes[index], "ascendancies", character)
        selected = [a for a in choices if a["id"] == asc]
        require(len(selected) == 1, f"{asc} does not belong uniquely to {character}")
        name = selected[0].get("name")
        require(isinstance(name, str) and name.strip(),
                f"{asc} is an unnamed Ascendancy placeholder")
    nodes = data["nodes"]
    ids = {}
    starts = set()
    for key, node in nodes.items():
        if node.get("id"):
            ids.setdefault(node["id"], []).append(key)
        if "classStartIndex" in node:
            indices = array(node, "classStartIndex", key)
            require(all(map(uint, indices)), f"{key}: invalid class start indices")
            if index in indices:
                starts.add(key)
    require(len(starts) == 1, "missing or ambiguous class start")
    if asc is not None:
        roots = {k for k, n in nodes.items() if n.get("isAscendancyStart") and n.get("ascendancyId") == asc}
        require(len(roots) == 1, "missing or ambiguous Ascendancy start")
        starts.update(roots)
    seen = set(starts)
    counts = [0, 0]
    grants = []
    for item, path in entries(build, "passives", "build"):
        label = item["id"]
        require(not item.get("weapon_set") and "level_interval" not in item,
                f"{path}: check set-specific or level-filtered paths separately")
        require(len(ids.get(label, [])) == 1, f"{path}: unresolved or ambiguous passive {label}")
        key = ids[label][0]
        node = nodes[key]
        require(key not in seen, f"{path}: duplicate or implicit start {label}")
        require(not any(node.get(flag) for flag in ("classStartIndex", "isAscendancyStart",
                "isMastery", "isFree", "isMultipleChoice", "isMultipleChoiceOption",
                "isMultipleChoiceVariant", "isBlighted")),
                f"{path}: special node {label} requires separate review")
        owner = node.get("ascendancyId")
        require(owner is None or owner == asc, f"{path}: wrong Ascendancy for {label}")
        neighbours = array(node, "in", label) + array(node, "out", label)
        require(all(isinstance(k, str) and k in nodes for k in neighbours),
                f"{path}: invalid connection for {label}")
        require(any(k in seen and nodes[k].get("ascendancyId") == owner for k in neighbours),
                f"{path}: no earlier connection for {label}")
        lock = node.get("unlockConstraint", {})
        prerequisites = array(lock, "nodes", f"{label}.unlockConstraint")
        require(lock.get("ascendancy", asc) == asc and all(str(k) in seen for k in prerequisites),
                f"{path}: check unlock prerequisites for {label}")
        seen.add(key)
        counts[owner is not None] += 1
        if node.get("grantedSkill"):
            grant = node["grantedSkill"]
            base = grant["baseType"]
            tabs = [(tab.get("name") or "").strip() for tab in array(grant, "gemTabs", label)]
            other = [name for name in tabs if name and name != base]
            detail = f" (other tabs: {', '.join(other)})" if other else ""
            grants.append(f"{label} -> {base}{detail}")
    print(f"Ordered tree: {counts[0]} regular, {counts[1]} Ascendancy nodes")
    for grant in grants:
        print(f"Review granted skill and supports: {grant}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("build", type=Path)
    parser.add_argument("--set-one", action="store_true", help="require shared passives and no swap slots")
    parser.add_argument("--tree", type=Path, help="GGG data.json for an ordered, unfiltered shared route")
    parser.add_argument("--character", help="class name in the tree, e.g. Shadow")
    args = parser.parse_args()
    if bool(args.tree) != bool(args.character):
        parser.error("supply --tree and --character together")
    try:
        build = read_json(args.build)
        shape(build, args.set_one)
        if args.tree:
            ordered_tree(build, read_json(args.tree), args.character)
        print("Build Planner v1 structure checked. Point budgets, gems, gear IDs and gameplay need separate checks.")
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as error:
        sys.exit(f"Cannot verify build: {error}")


if __name__ == "__main__":
    main()
