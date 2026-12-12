"""Builds src/data/game.json from the SatisfactoryTools game data (MIT, greeny/SatisfactoryTools).

Usage: python3 scripts/build_data.py
Only the data JSON is used; no image from that repository is copied.
Icons are loaded at runtime from the Satisfactory wiki (satisfactory.wiki.gg).
"""
import json
import os
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "source", "data1.0.json")
FR = json.load(open(os.path.join(HERE, "fr.json"), encoding="utf-8"))
OUT = os.path.join(HERE, "..", "src", "data", "game.json")

d = json.load(open(SRC, encoding="utf-8"))
S, R, B, I = d["schematics"], d["recipes"], d["buildings"], d["items"]

MILESTONE_TYPES = ("EST_Milestone", "EST_Tutorial")


ICON_FIX = json.load(open(os.path.join(HERE, "icon_names.json"), encoding="utf-8"))


def icon(name):
    """Path of the image on the wiki (MediaWiki stores files under md5-based folders)."""
    import hashlib
    f = ICON_FIX.get(name, name).replace(" ", "_") + ".png"
    h = hashlib.md5(f.encode("utf-8")).hexdigest()
    return f"{h[0]}/{h[:2]}/{f}"


def unlockers(recipe_id):
    return [s for s in S.values() if recipe_id in s["unlock"]["recipes"]]


def building_tier(bid):
    """Lowest milestone tier unlocking the build recipe of a building."""
    tiers = []
    for r in R.values():
        if r["forBuilding"] and any(p["item"] == bid for p in r["products"]):
            for s in unlockers(r["className"]):
                if s["type"] in MILESTONE_TYPES:
                    tiers.append(s["tier"])
    return min(tiers) if tiers else None


def mam_tree(cls):
    part = cls.split("_")[1]
    return {
        "Caterium": "Caterium", "Quartz": "Quartz", "Sulfur": "Soufre",
        "Mycelia": "Mycélium", "PowerSlugs": "Limaces d'énergie",
        "Nutrients": "Nutriments", "Alien": "Technologie extraterrestre",
    }.get(part, "Organismes extraterrestres")


items = {}
for cls, it in I.items():
    items[cls] = {
        "en": it["name"],
        "fr": FR["items"].get(it["name"], it["name"]),
        "liq": bool(it["liquid"]),
        "icon": icon(it["name"]),
        "energy": it["energyValue"],
    }

# production buildings
machine_buildings = {}
for r in R.values():
    if r["inMachine"]:
        for b in r["producedIn"]:
            machine_buildings[b] = True
buildings = {}
for bid in machine_buildings:
    b = B[bid]
    buildings[bid] = {
        "en": b["name"], "fr": FR["buildings"].get(b["name"], b["name"]),
        "icon": icon(b["name"]), "power": b["metadata"]["powerConsumption"],
        "tier": building_tier(bid), "kind": "machine",
    }

# extractors
EXTRACTORS = {
    "Desc_MinerMk1_C": 60, "Desc_MinerMk2_C": 120, "Desc_MinerMk3_C": 240,
    "Desc_OilPump_C": 120, "Desc_WaterPump_C": 120,
}
for bid, rate in EXTRACTORS.items():
    b = B[bid]
    res = d["miners"][bid]["allowedResources"] if bid in d["miners"] else ["Desc_Water_C"]
    buildings[bid] = {
        "en": b["name"], "fr": FR["buildings"].get(b["name"], b["name"]),
        "icon": icon(b["name"]), "power": b["metadata"]["powerConsumption"],
        "tier": building_tier(bid), "kind": "extractor", "rate": rate,
        "resources": res, "purity": bid != "Desc_WaterPump_C",
    }

# generators (1.0: power is linear with clock speed)
GEN_WATER = {"Desc_GeneratorCoal_C": 45}
for bid in ("Desc_GeneratorCoal_C", "Desc_GeneratorFuel_C", "Desc_GeneratorBiomass_Automated_C"):
    g, b = d["generators"][bid], B[bid]
    fuels = []
    for f in g["fuel"]:
        e = I[f]["energyValue"]
        if e > 0:
            fuels.append([f, round(g["powerProduction"] * 60 / e, 4)])
    buildings[bid] = {
        "en": b["name"], "fr": FR["buildings"].get(b["name"], b["name"]),
        "icon": icon(b["name"]), "power": g["powerProduction"],
        "tier": building_tier(bid), "kind": "generator", "fuels": fuels,
        "water": GEN_WATER.get(bid, 0),
    }

# MAM research that unlocks machine recipes
mam = {}
for s in S.values():
    if s["type"] == "EST_MAM":
        mam[s["className"]] = {"en": s["name"], "tree": mam_tree(s["className"])}


def per_min(lst, time):
    out = []
    for x in lst:
        amt = x["amount"]
        out.append([x["item"], round(amt * 60 / time, 6)])
    return out


recipes = {}
for rid, r in R.items():
    if not r["inMachine"] or not r["producedIn"]:
        continue
    bid = r["producedIn"][0]
    if bid not in buildings:
        continue
    unlock = []
    for s in unlockers(rid):
        if s["type"] in MILESTONE_TYPES:
            unlock.append({"k": "m", "tier": s["tier"]})
        elif s["type"] == "EST_MAM":
            unlock.append({"k": "mam", "id": s["className"]})
        elif s["type"] == "EST_Alternate":
            req_tier, req_mam = 0, []
            for c in s["requiredSchematics"]:
                rs = S.get(c)
                if not rs:
                    continue
                if rs["type"] in MILESTONE_TYPES:
                    req_tier = max(req_tier, rs["tier"])
                elif rs["type"] == "EST_MAM":
                    req_mam.append(c)
            unlock.append({"k": "alt", "tier": req_tier, "mam": req_mam})
    name = r["name"]
    prod_names = [I[p["item"]]["name"] for p in r["products"]]
    if r["alternate"]:
        base = name.replace("Alternate: ", "")
        fr = "Alt. : " + FR["alternates"].get(base, base)
    elif name in FR["recipes"]:
        fr = FR["recipes"][name]
    elif name in prod_names or name in FR["items"]:
        fr = FR["items"].get(name, name)
    else:
        fr = name
    recipes[rid] = {
        "en": name, "fr": fr, "alt": r["alternate"], "b": bid,
        "in": per_min(r["ingredients"], r["time"]),
        "out": per_min(r["products"], r["time"]),
        "unlock": unlock,
    }

# logistics capacities
belts = []
for i, rate in enumerate([60, 120, 270, 480, 780, 1200], start=1):
    bid = f"Desc_ConveyorBeltMk{i}_C"
    belts.append({"mk": i, "rate": rate, "tier": building_tier(bid)})
pipes = [
    {"mk": 1, "rate": 300, "tier": building_tier("Desc_Pipeline_C")},
    {"mk": 2, "rate": 600, "tier": building_tier("Desc_PipelineMK2_C")},
]

milestones = defaultdict(list)
for s in S.values():
    if s["type"] in MILESTONE_TYPES:
        milestones[s["tier"]].append(s["name"])

used_items = set()
for r in recipes.values():
    for x in r["in"] + r["out"]:
        used_items.add(x[0])
for b in buildings.values():
    used_items.update(b.get("resources", []))
    used_items.update(f for f, _ in b.get("fuels", []))
items = {k: v for k, v in items.items() if k in used_items}
mam_used = set()
for r in recipes.values():
    for u in r["unlock"]:
        if u["k"] == "mam":
            mam_used.add(u["id"])
        if u["k"] == "alt":
            mam_used.update(u["mam"])
mam = {k: v for k, v in mam.items() if k in mam_used}

game = {
    "source": "Données : SatisfactoryTools (greeny, MIT), version 1.0 du jeu. Icônes : satisfactory.wiki.gg.",
    "items": items, "buildings": buildings, "recipes": recipes, "mam": mam,
    "belts": belts, "pipes": pipes, "milestones": dict(milestones),
}
os.makedirs(os.path.dirname(OUT), exist_ok=True)
json.dump(game, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print(len(items), "items,", len(buildings), "buildings,", len(recipes), "recipes,", len(mam), "MAM")
