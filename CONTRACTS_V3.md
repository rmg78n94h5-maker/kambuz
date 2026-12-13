# Kambuz 3.0 beta — isolated contracts

Production database: additive tables and contract RPCs installed. Legacy tables are unchanged (293 items, 1054 operations, 146 price records at baseline). No real new contract was created.

Implemented: account-bound contract picker and cloud catalogue creation; copies names, units, categories and other reference metadata with fresh IDs, zero stock and no prices. Isolated local storage for each contract and account; scoped table and RPC adapter; owner-scoped RLS; existing legacy API remains intact. Existing contract data remains editable, not a locked archive. New contract creation requires internet and a valid account; existing cached workspaces can open offline. Budget is RUB only; the contract picker computes the current month's accrued food allowance and known food expense from local operations, flags unpriced or unclassified records. Crew size is constant; today's full daily allowance is included. New workspaces refresh on opening, reconnecting, foregrounding or manual sync; no realtime subscription until verified.

Tests: JS storage and cloud routing unit tests; SQL migration tested in a rolled-back transaction with two test contracts, stock receipts, priced expense, idempotency, deletion, cross-contract write/merge rejection, and RLS checks. No mobile-device end-to-end testing yet.

Remaining: read-only archive / closing report, price import UX and multiple currencies, budget editing and crew changes, provisioning and supply forecasts, realtime testing. Do not mix or reset old data. Before relying on the app at sea, perform a real device test with a disposable contract, sync and reopen offline.

Run: node contract-addon.test.cjs.

## Beta 3

Added new-contract closure with server-side immutable archive and closure timestamp. Write triggers serialize against closure and reject subsequent inventory, operation, price and audit writes; archived rows remain readable by owner. Archive reports and active/legacy contract reports use paginated server data with explicitly labeled cached fallback; PDF and CSV exports are available. Provision suggestions use consumption (not writeoffs) over up to 30 completed days, require at least three days for rate forecasts, respect minimum stock, and default to 14 days. The previous legacy warehouse is reportable but remains editable for compatibility. Closing requires the current new contract, online access and an empty local queue; other devices must have synced. No currency conversion, native XLSX, or mobile device end-to-end testing yet.
