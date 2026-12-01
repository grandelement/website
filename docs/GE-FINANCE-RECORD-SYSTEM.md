# GE Studios financial record system — implementation and launch gates

GEAR owns product presentation and storefront links; FINANCE owns the private transaction ledger and AQUA readiness. The public route /support/?section=merch, SKU identifiers and merchandise configuration keys are preserved. No financial record belongs in GitHub or public website config.

## What this change implements
- Existing private orders schema extended with an append-only event journal; order creation and verified provider status changes are written in D1 batches.
- Checkout retries use a single random attempt ID and hashed bearer token; uncertain invoice creation requires reconciliation rather than an automatic second invoice.
- Existing BTCPay webhook signature and authenticated invoice validation retained, with a verified provider-order association and recovery of an invoice received before the initial response.
- Owner-authenticated FINANCE dashboard uses a private Worker binding and separate service credential; recent order IDs/status/amounts and ledger counts are read-only. No customer email, wallet key or access token is exposed by this dashboard.
- Email-verified customer recovery and a MY PURCHASES history view are implemented in source; a new device can retrieve the same order ledger without its original browser token.
- An independent encrypted backup agent exports D1, uploads/readbacks the archive from a separately owned Google Drive remote, verifies an isolated restore and reports limited proof to Finance. New payments require a fresh proof within 36 hours.
- Live payment gates remain false. A failed connection must never be shown as an empty ledger.

## Required before launch
1. Provision the private ge-support-payments D1 database and apply support/payments/schema.sql. Configure the payment Worker and the Publisher's GE_FINANCE service binding. Set a distinct matching FINANCE_ADMIN_TOKEN secret on both Workers.
2. Connect merchant-controlled AQUA through a verified production BTCPay instance, and supported SamRock/Boltz integration where applicable. Keep seed and private keys offline in trustee-controlled custody. Never enter them into Back Room.
3. Configure the verified transactional sender (Resend), RECOVERY_ENABLED and secrets; test email recovery from two actual devices. Link the same order ID to verified GE Vault customer access grants; purchase history is not yet a delivered music entitlement. Anonymous fan identifiers and shared access codes are not verified customer identities.
4. Add accounting journals and reconciliation for actual cryptocurrency units, transaction identifiers, network, USD valuation and its source/time, fees, gross/net receipts, tax, refunds, charge adjustments, expenses, cost basis, rights/licensing and royalty allocations. Record reversals as new entries. Provider invoice status alone is not full accounting evidence.
5. Connect and test private music storage, download/access entitlements, delivery receipts, shipping, sales taxes and Gear fulfillment. Do not mark an order fulfilled merely because its invoice is settled.
6. Install and schedule support/payments/backup_finance.py per BACKUP.md. Verify its first real D1 export, independent remote readback and restore proof; add BTCPay provider exports, protected keys, retention and periodic manual restore drills. D1 Time Travel alone is not a permanent archive. Record last verified backup and restore, and reconcile wallet/provider/order records. Nothing in this source proves that a production backup exists.
7. Test with separate testnet/regtest data, simulate duplicate and delayed callbacks, underpayment, expiry, failure, refresh, lost device, restore and fulfillment. Then independently verify actual receipt and refund in a low-value mainnet test. Keep PAYMENTS_ENABLED, DELIVERY_AUDITED, FINANCIAL_RECORDS_AUDITED and AQUA_RECEIVING_VERIFIED false until the entire sequence is proven.

Trust/entity ownership, tax treatment, licensing, privacy, retention and compliance must be independently reviewed. Security controls do not confer immunity from lawful tax obligations or legal process.
