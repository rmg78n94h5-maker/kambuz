# Linen and sanitary equipment source review 5.2.5-beta.6

Public ShipServ catalogue pages inspected on 2026-12-15. Actual code, dimensions and order units compared; ST/PCE/PA/CL/SET mapped to current order units. Individually confirmed changed plumbing models replace the catalogue description but retain the former record and require supplier compatibility confirmation. Existing drafts and inventory are not rewritten. Prior review flags retained. Missing codes listed as candidates only. No verification of fire certification, photographs, latest licensed official catalogue, or iPhone end-to-end operation. Source links stored per checked item.

{
  "result": {
    "checked": 108,
    "newOnline": 107,
    "corrected": [
      {
        "code": "530211",
        "before": "HAND BASIN CORNER WALL HUNG (L7) 601X475MM 4.5LTR",
        "after": "HAND BASIN CORNER WALL HUNG (L30D) 552X470MM 4.5LTR"
      },
      {
        "code": "530301",
        "before": "WATER CLOSET WASH-DOWN MODEL C-14",
        "after": "WATER CLOSET WASH-DOWN MODEL CS140"
      },
      {
        "code": "530311",
        "before": "WATER CLOSET SIPHONIC WASH-DOWN MODEL C-21",
        "after": "WATER CLOSET SIPHONIC WASH-DOWN MODEL C21N"
      },
      {
        "code": "530341",
        "before": "WATER SUPPLY W/STOP T4B 1/2\" DISTANCE END/END 698MM",
        "after": "WATER SUPPLY W/STOP TL4D1FU 1/2\" DISTANCE END/END 706MM"
      },
      {
        "code": "530342",
        "before": "PLUG& CHAIN WASTE W/S-TRAP T6S END/END613MM 1-1/4\" F/LAVATORY",
        "after": "S-TRAP 1-1/4\" W/PLUG & CHAIN T6BMS"
      },
      {
        "code": "530345",
        "before": "INLET SPUD 32MM MODEL T82C32 FOR LAVATORY",
        "after": "INLET SPUD 32MM MODEL T82CR32 FOR LAVATORY"
      },
      {
        "code": "530346",
        "before": "INLET SPUD 32MM MODEL T52S32R FOR LAVATORY",
        "after": "INLET SPUD 32MM MODEL T52SR32 FOR LAVATORY"
      }
    ],
    "differences": [
      {
        "code": "530126",
        "local": "FAUCET WALL W/ADJ FLANGE 13(1/2)",
        "localUnit": "PCS",
        "sourceRu": "Кран настенный с регулируемым фланцем, 1/2″",
        "sourceUnit": "PCE"
      }
    ],
    "missing": [],
    "updated": 57,
    "contents": 2,
    "candidates": [
      {
        "code": "150525",
        "ru": "Складная сушилка для белья, около 100 × 70 см",
        "url": "https://impa-catalogue.shipserv.com/15-cloth-linen-products/laundry-accessories/laundry-racks"
      },
      {
        "code": "150541",
        "ru": "Прозрачный пластиковый контейнер с крышкой, внутренние размеры 442 × 298 × 170 мм",
        "url": "https://impa-catalogue.shipserv.com/15-cloth-linen-products/laundry-accessories/plastic-clear-storage-containers"
      },
      {
        "code": "150542",
        "ru": "Прозрачный пластиковый контейнер с крышкой, внутренние размеры 442 × 298 × 255 мм",
        "url": "https://impa-catalogue.shipserv.com/15-cloth-linen-products/laundry-accessories/plastic-clear-storage-containers"
      },
      {
        "code": "150543",
        "ru": "Прозрачный пластиковый контейнер с крышкой, внутренние размеры 436 × 292 × 355 мм",
        "url": "https://impa-catalogue.shipserv.com/15-cloth-linen-products/laundry-accessories/plastic-clear-storage-containers"
      },
      {
        "code": "150544",
        "ru": "Прозрачный пластиковый контейнер с крышкой, внутренние размеры 541 × 371 × 210 мм",
        "url": "https://impa-catalogue.shipserv.com/15-cloth-linen-products/laundry-accessories/plastic-clear-storage-containers"
      },
      {
        "code": "150545",
        "ru": "Прозрачный пластиковый контейнер с крышкой, внутренние размеры 541 × 371 × 310 мм",
        "url": "https://impa-catalogue.shipserv.com/15-cloth-linen-products/laundry-accessories/plastic-clear-storage-containers"
      },
      {
        "code": "150546",
        "ru": "Прозрачный пластиковый контейнер с крышкой, внутренние размеры 535 × 365 × 398 мм",
        "url": "https://impa-catalogue.shipserv.com/15-cloth-linen-products/laundry-accessories/plastic-clear-storage-containers"
      },
      {
        "code": "150551",
        "ru": "Тележка для контейнера, внутренний размер рамки 355 × 500 × 135 мм",
        "url": "https://impa-catalogue.shipserv.com/15-cloth-linen-products/laundry-accessories/dollies"
      },
      {
        "code": "150552",
        "ru": "Тележка для контейнера, внутренний размер рамки 440 × 610 × 135 мм",
        "url": "https://impa-catalogue.shipserv.com/15-cloth-linen-products/laundry-accessories/dollies"
      },
      {
        "code": "530225",
        "ru": "Малый подвесной умывальник L210C, 500 × 400 мм, 4 л",
        "url": "https://impa-catalogue.shipserv.com/53-lavatory-equipment/hand-basins/wall-hung-hand-basins-small-size"
      },
      {
        "code": "530242",
        "ru": "Большой подвесной умывальник L250C, 560 × 460 мм, 6,5 л",
        "url": "https://impa-catalogue.shipserv.com/53-lavatory-equipment/hand-basins/hand-basins-wall-hung-large-size"
      }
    ]
  },
  "totalPublic": 636,
  "reviewRequired": 170,
  "ruDetailed": 891,
  "tests": [
    "all codes retained and unique",
    "no order unit mutation",
    "only individually verified model corrections change English text",
    "all source rows accounted",
    "no prior warnings removed",
    "white and blue sheet distinct",
    "mattress and foundation separate",
    "laundry peg package",
    "new CS140 flagged and old C-14 kept",
    "basin new dimensions and model",
    "no verified photo assertions",
    "versioned offline shell"
  ]
}
