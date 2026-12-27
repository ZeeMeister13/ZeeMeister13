"""Turn the 5e-bits SRD JSON into the compact files the site loads.

Usage: python3 build-srd.py <folder of downloaded JSON> <output folder>
Expects files named src_<edition>_en_<Kind>.json, taken from
github.com/5e-bits/5e-database, src/<edition>/en/5e-SRD-<Kind>.json
"""
import json, re, sys

src, out = sys.argv[1:3]
LEVELS = {}  # spell name -> base level
AB = ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"]


def text(v):
    return "\n".join(v) if isinstance(v, list) else (v or "")


def usage(u):
    if not u:
        return ""
    t = u.get("type", "")
    if t == "per day":
        lair = u.get("times_in_lair")
        return f"{u['times']}/day" + (f", or {lair}/day in lair" if lair else "")
    if t == "recharge on roll":
        lo = u.get("min_value", 6)
        return "Recharge 6" if lo == 6 else f"Recharge {lo}-6"
    if t == "recharge after rest":
        return "Recharges after a " + " or ".join(u.get("rest_types", [])) + " rest"
    return t


def feats(items):
    r = []
    for a in items or []:
        name, u = a["name"], usage(a.get("usage"))
        if u and "(" not in name:
            name += f" ({u})"
        d = text(a.get("desc"))
        if d.rstrip().endswith(":"):
            # The 2024 data keeps spell lists apart from the text, and leaves out a few other lists.
            d += spell_list(a) or "\n*The source data leaves out this list. Check the rulebook, or the 2014 version.*"
        r.append([name, d])
    return r


def spell_list(a):
    groups = {}
    for s in a.get("spellcasting", {}).get("spells", []):
        u = s.get("usage", {})
        base = LEVELS.get(s["name"], s["level"])
        up = f" (level {s['level']} version)" if base and s["level"] > base else ""
        k = f"{u['times']}/day each" if u.get("type") == "per day" else "At will"
        groups.setdefault(k, []).append(f"[[{s['name']}]]{up}")
    return "".join(f"\n- **{k}:** {', '.join(v)}" for k, v in groups.items())


def ac(m):
    a = m["armor_class"][0]
    why = a.get("desc") or ", ".join(x["name"].lower() for x in a.get("armor", []))
    if not why and a.get("type") == "natural":
        why = "natural armor"
    return str(a["value"]) + (f" ({why})" if why else "")


def monster(m):
    saves, skills = [], []
    for p in m["proficiencies"]:
        n = p["proficiency"]["name"]
        (saves if n.startswith("Saving") else skills).append(f"{n.split(': ')[1].title()} {p['value']:+d}")
    speed = ", ".join(
        "hover" if k == "hover" else (v if k == "walk" else f"{k} {v}") for k, v in m["speed"].items() if v)
    senses = ", ".join(f"{k.replace('_', ' ')} {v}" for k, v in m["senses"].items())
    d = {
        "n": m["name"], "size": m["size"], "type": m["type"] + (f" ({m['subtype']})" if m.get("subtype") else ""),
        "al": m["alignment"], "ac": ac(m), "hp": m["hit_points"],
        "hd": re.sub(r"\s*([+-])\s*", r" \1 ", m["hit_points_roll"]), "sp": speed,
        "ab": [m[a] for a in AB], "sv": ", ".join(saves), "sk": ", ".join(skills),
        "vu": "; ".join(m["damage_vulnerabilities"]), "re": "; ".join(m["damage_resistances"]),
        "im": "; ".join(m["damage_immunities"]), "ci": ", ".join(c["name"] for c in m["condition_immunities"]),
        "se": senses, "la": m["languages"], "cr": m["challenge_rating"], "pb": m["proficiency_bonus"], "xp": m["xp"],
        "gear": m.get("gear", ""), "tr": feats(m.get("special_abilities")), "ac_": feats(m.get("actions")),
        "ba": feats(m.get("bonus_actions")), "rx": feats(m.get("reactions")), "lg": feats(m.get("legendary_actions")),
    }
    return {k: v for k, v in d.items() if v not in ("", [], None)}


def spell(s):
    comp = ", ".join(s["components"]) + (f" ({s['material'].rstrip('.')})" if s.get("material") else "")
    d = {
        "n": s["name"], "lv": s["level"], "sc": s["school"]["name"], "ct": s["casting_time"], "rg": s["range"],
        "co": comp, "du": s["duration"], "conc": int(s["concentration"]), "rit": int(s["ritual"]),
        "cl": ", ".join(c["name"] for c in s["classes"]),
        "d": text(s.get("desc") or s.get("description")), "hl": text(s.get("higher_level")),
    }
    return {k: v for k, v in d.items() if v not in ("", None)}


for ed in ("2014", "2024"):
    load = lambda k: json.load(open(f"{src}/src_{ed}_en_{k}.json", encoding="utf-8"))
    LEVELS = {s["name"]: s["level"] for s in load("Spells")}
    by = lambda x: x["n"].lower()
    data = {
        "monsters": sorted(map(monster, load("Monsters")), key=by),
        "spells": sorted(map(spell, load("Spells")), key=by),
        "conditions": [{"n": c["name"], "d": text(c.get("desc") or c.get("description"))} for c in load("Conditions")],
    }
    rows = ",\n".join(
        f'"{k}":[\n' + ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in v) + "\n]"
        for k, v in data.items())
    with open(f"{out}/srd-{ed}.js", "w", encoding="utf-8") as f:
        f.write(f'(window.SRD ??= {{}})["{ed}"] = {{\n{rows}\n}};\n')
    print(ed, {k: len(v) for k, v in data.items()})
