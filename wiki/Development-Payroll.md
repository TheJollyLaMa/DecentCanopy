# Development payroll

[Wiki home](Home.md) · [Admin settlement](Admin-Playbook.md)

## Join and contribute

1. Open **About -> File an Issue** and submit the [contributor request](../.github/ISSUE_TEMPLATE/contributor-request.yml) with your GitHub username and EVM wallet.
2. The maintainer reviews it and registers the approved username/wallet in [contributor accounts](../contributor-accounts.json). Submitting a request is not automatic approval. Registration in **any** Decent payroll repo counts here too: [Sync Shared Contributors](../.github/workflows/sync-shared-contributors.yml) imports it before each Bounty Bot run and every six hours ([how it works](https://github.com/TheJollyLaMa/DecentBusking/blob/main/docs/PAYROLL.md#merge-and-recovery)).
3. Pick or propose an issue with `bounty: <amount> USDC`, and merge a pull request referencing that issue (for example `Closes #123`).
4. [Bounty Bot](../.github/workflows/bounty-bot.yml) queues eligible whitelisted contributions and accrues account totals. The owner later authorizes the on-chain payment.

An unwhitelisted bot PR author can resolve to a whitelisted issue assignee. Match the intended implementer before merging; the workflow is not proof of who performed the work.

Optional `idea-credit: @username` gives a registered idea author 20%, with 80% to the implementer. Both must be registered. Duplicate labels for the same currency and amounts beyond the ledger's precision are rejected, not rounded.

## Testing

Use `test-bounty: <amount> USDC`; a tester comments `/test-complete`, then the owner reviews and comments `/test-approved`. [Testing Bounty](../.github/workflows/testing-bounty.yml) processes eligible reports. These are GitHub development workflows, not Discord activities.

## What is automatic?

Queueing and accounting are automated. Sending money is **not**: the owner wallet pays through the Base router, then the owner runs Settle Payroll with only the confirmed payout hash. The workflow reads that transaction on Base and settles each pending entry with a matching `PayrollPaid` event from the router (same fund, asset, recipient, amount and work reference). The contributor, issue, role and currency inputs are optional filters.

- [Payroll queue](../payroll-queue.json): pending and settled entries.
- [Asset settings](../payroll-assets.json): Base router, tokens, decimals and current allocation.
- New development and pinner rewards are USDC-only. Old ART entries/configuration remain for historical compatibility, not new rewards.
- GitHub whitelist approval and on-chain contributor approval are separate. Payouts need both a valid registered recipient and router permissions/funding.

## Dev fund and Monday payroll

Anyone, including the owner, can open **About → Fund Us → Development** and choose a Base USDC amount. `canopyrepo-dev-fund` is the public label, not a second allocation: the preview and deposit use `decentcanopy-repo-dev` from [payroll settings](../payroll-assets.json). The wallet approves the exact amount if needed and confirms the deposit. An inactive or missing allocation cannot receive deposits. Admin payroll still shows balances and handles payouts.

Below this repo's entries, **🎸 DecentBusking repo payroll** shows Busking's queue, its fund balance and any shortfall. Pay it from Busking's own `dbusk-repo-dev` allocation without leaving the Canopy. Busking's payroll panel shows this repo's queue the same way, so both repos can be settled in one session. Only exactly registered contributors are payable from the other repo's panel; pinner, airdrop and moved-wallet entries stay in their home panel. Payment references are identical in both panels, so neither can pay an entry twice. After paying, copy the transaction hash (📋) and run that repo's Settle Payroll workflow with it. One run records every entry that transaction paid. The shared code is vendored from [DecentBusking](https://github.com/TheJollyLaMa/DecentBusking/blob/main/docs/PAYROLL.md#sibling-repo-payroll-decentcanopy).

A bounty label is not a funded guarantee. Agree on work, approval and available funds with the maintainer before starting.
