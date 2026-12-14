# Offline RUB costing

Local operations store price, amount and source before sync. Cache of invoice price history is contract-scoped through the stock snapshot. Latest effective price at operation date, then dated item price fallback; no currency conversion online. Unknown is null. Local amounts are provisional; server remains authoritative and may differ after unseen backdated invoices. No schema change. Existing historical confirmed expenses unchanged. Initial online synchronization is necessary to download invoice history; offline invoice posting is unchanged. Browser/device regression and actual sync still require testing.

Core checks: dated invoice, future price, missing price, zero explicit price, item price fallback, no future fallback, decimal half up, unit mismatch history, frozen local operation.
