# Kambuz 3.0 — contract isolation preview

Do not deploy this branch to the production Pages URL. The Supabase project was paused; restoration is in progress and live schema reads fail. No production rows or schema changed.

This branch stages a contract picker and isolated local workspaces. Existing keys and cloud config are retained for the legacy workspace. New contracts are local-only until verified cloud migration. Copy only item metadata, create new IDs, zero stock, no prices or operations. The previous workspace is still editable; archive locking is not implemented.

Before production: inspect current live tables and RPC/RLS policies; verified backup and baseline counts; add vessels, contracts and membership; scope item/operation/price/deletion/merge tables and every RPC; reconcile pending queues; test cross-contract reads and writes, offline sync, and archives. No destructive reset. Real contract data must not be entered into this preview.

Run `node contract-addon.test.cjs`.
