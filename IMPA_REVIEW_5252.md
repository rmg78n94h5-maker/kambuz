# Public source reconciliation 5.2.5-beta.2

Individual variant facts (code/type/size or volume/order unit) compared with public ShipServ family pages on 2026-12-15. Current local English descriptions and units are preserved; mismatches are explicitly flagged rather than silently overwritten. No code added or removed. Existing supplier conflicts remain flagged. No claim that these public pages are the current official licensed IMPA database, nor that images are verified. No stock or draft mutation. End-to-end iPhone testing not performed.

{
  "checked": 117,
  "newOnline": 114,
  "missing": [
    "171722",
    "171723",
    "171728",
    "171939",
    "171940",
    "172441",
    "172442",
    "172443",
    "172444",
    "172445",
    "172446",
    "172447",
    "172448",
    "172449",
    "172450",
    "172461",
    "172462",
    "172463",
    "172464",
    "172465"
  ],
  "mismatch": [
    {
      "code": "174108",
      "name": "BOTTLE BRUSH 75MM X 140MM",
      "uom": "PCS",
      "expected": [
        "BOTTLE BRUSH",
        "75MMX140MM"
      ],
      "expectedUnit": "PCS"
    }
  ],
  "updated": 111,
  "allOnline": 184,
  "reviewRequired": 160,
  "tests": [
    "all 2558 retained",
    "no English or order unit silently overwritten",
    "checked records exact source matches",
    "steel pan checked",
    "ladle checked",
    "Scotch-Brite conflict still requires supplier review",
    "no previously flagged code released",
    "images not marked verified",
    "Russian names retained",
    "versioned offline shell"
  ]
}

Official data licence: https://www.marinestoresguide.com/data-licence
