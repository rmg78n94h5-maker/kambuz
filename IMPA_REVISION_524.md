# IMPA catalogue revision 5.2.4 beta 1

All 2558 working rows compared against the locally bundled supplier catalogue, including full description and order unit, not just numeric token differences. Same text is not independent confirmation because most entries originate in the supplier list. Manual facts transcribed from the user-supplied third edition PDF visual pages 36–38, 40, 66–70, 82, 96, 102, 104, 442–444. No current vendor verification. Historical rows with differences retain both variants; confirmed corrections limited to supplier and historical agreement. Russian display labels include explicit source dimensions, capacity, materials and other extracted qualifiers; these are not claimed complete manual translations. All existing warehouse records, links and saved draft contents untouched. New draft entry requires selecting a variant for review items; automatic proposal excludes conflicts and unsupported codes. Old draft editing preserves the chosen description and order unit unless explicitly changed; no quantity conversion inferred. Critical unverified images hidden. Existing generic offline schematics are not product photos. Remaining unverified rows, current manufacturer compatibility, all images, and iPhone end-to-end testing remain open. No full manual catalogue certification.

{
  "total": 2558,
  "checked": 456,
  "correctedUnits": 1,
  "rawUnitDifferences": 32,
  "unitNotation": 9,
  "openConflicts": 46,
  "unknownRussian": 0,
  "schematics": 99,
  "allReviewed": 2558,
  "supplierMatches": 2434,
  "supplierMissing": 124,
  "scanCodeCandidates": 661,
  "scanPrefixOnly": 1842,
  "noScanEvidence": 55,
  "addedRussianTypes": 930,
  "russianTypeOnly": 1602,
  "newNumericFlags": 18,
  "duplicateSupplierCodes": 0,
  "invalidRows": 0,
  "originalImagesVerified": 0,
  "manualTypeTranslations": 256,
  "rowsCompared": 2558,
  "sourceExact": 2334,
  "sourceDifferent": 100,
  "sourceMissing": 124,
  "manualPrevious": 99,
  "manualNew": 357,
  "manualTotal": 456,
  "correctedDescriptions": 40,
  "unresolved": 46,
  "critical": 11,
  "sourceUnconfirmed": 124,
  "ruDetailed": 449,
  "ruStructured": 1981,
  "ruWithoutSpecs": 128,
  "invalid": 0,
  "revision": "5.2.4"
}

Tests: full catalogue processed; source comparison partitions catalogue; unique valid identifiers and order units; correct colander diameters; correct soup container capacities; correct bedspread colors; correct C48 unit; correct sanitation models; all nine unconfirmed brazier codes require review; historical SET discrepancy retained; manual rows preserve evidence; all previous manual rows retained; source names changed only explicit supported corrections; all entries display Russian label; all unsafe sources blocked from automatic proposals; script load and cache.
