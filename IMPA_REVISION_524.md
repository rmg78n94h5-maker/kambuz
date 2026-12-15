# IMPA catalogue revision 5.2.4 beta 1

All 2558 rows compared with the bundled historical supplier list. Matching inherited records are not independent validation. Historical PDF page evidence for 456 records; 357 newly transcribed from visual tables. Explicitly inspected online ShipServ catalogue records are identified by source URL and date in the CSV. Where historical sizes or models disagree with the online source, the online variant takes precedence, with historical evidence retained. The source does not establish supplier availability or the latest official IMPA edition. Russian structured labels preserve known parameters but are not all complete manual translations. Review flags exclude automatic proposals; an order variant must be chosen explicitly. Existing saved drafts and stock remain untouched. Unverified photos and iPhone end-to-end testing remain open. No full manual certification.

{
  "total": 2558,
  "checked": 456,
  "correctedUnits": 6,
  "rawUnitDifferences": 32,
  "unitNotation": 9,
  "openConflicts": 28,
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
  "correctedDescriptions": 33,
  "unresolved": 28,
  "critical": 1,
  "sourceUnconfirmed": 112,
  "ruDetailed": 479,
  "ruStructured": 1953,
  "ruWithoutSpecs": 126,
  "invalid": 0,
  "revision": "5.2.4",
  "modernChecked": 61,
  "modernSupplierMissingResolved": 12,
  "reviewRequired": 161
}

Tests: original historical audit tests (16), followed by final online reconciliation checks (16) and UI JavaScript syntax check. The later online checks supersede historical-only assertions on colander sizes, bedspreads and sanitary models.
