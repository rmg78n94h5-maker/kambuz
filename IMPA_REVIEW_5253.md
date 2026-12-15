# Tableware source review 5.2.5-beta.3

Seven public ShipServ family pages inspected on 2026-12-15: engraved, plain and standard cutlery, plastic cutlery, white chinaware, melamine and ordinary glassware. Only existing records whose normalized order descriptions and order unit match the public entry are marked checked. MTML PCE/PR mapped to existing PCS/PRS. Glassware supply pack of 12 is separate from the order quantity in pieces. Original English order text and unit unchanged, prior review flags retained. Missing codes listed as candidates rather than silently added. No photo verification, no iPhone E2E test. Sources are stored per item, not independent confirmation of the official licensed current edition.

{
  "result": {
    "checked": 164,
    "newOnline": 164,
    "missing": [
      {
        "code": "170124",
        "ru": "Нож для стейка, нержавеющая сталь с содержанием хрома 18%, рукоятка с гравировкой",
        "url": "https://impa-catalogue.shipserv.com/17-tableware-galley-utensils/cutlery/cutlery-engraved-handle"
      }
    ],
    "differences": [],
    "updated": 164,
    "packaging": 20
  },
  "totalPublic": 349,
  "reviewRequired": 159,
  "ruDetailed": 706,
  "tests": [
    "all codes retained and unique",
    "no order text or unit mutation",
    "all source rows accounted",
    "no prior warnings removed",
    "glass packaging separate from order unit",
    "tongs retain pair unit",
    "sectioned plate translated",
    "no unverified photos promoted",
    "versioned offline shell"
  ]
}
