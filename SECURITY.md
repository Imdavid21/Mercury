# Security

Mercury runs on Stellar testnet with test tokens. The contracts have not been audited. Do not use them with real funds.

## Report a vulnerability

Use GitHub's private vulnerability reporting on this repository (Security, then Report a vulnerability). If it is not available to you, open an issue that says only that you have a report, without details.

## Privileged roles

On testnet one account, the keeper in `apps/web/lib/keeper.json`, holds every role. No contract is upgradeable.

| Contract | Role | Can | Delay |
| --- | --- | --- | --- |
| Ratings | Rater | Publish grades | Cuts instant, raises wait one hour |
| Ratings | Admin | Replace rater or admin, change the raise delay | None |
| Vaults | Keeper | Move funds between registered markets inside the floor, caps and buffer | None |
| Vaults | Admin | Register markets, change settings, pause deposits | None |
| Desk | Admin | Add collateral, change rate, limits and liquidation settings | None |
| Price Guard | Admin | Choose feeds, spread and age limits | None |
| Session Guard | Nobody | It has no admin. A passkey account's owner opens a session, which ends within a day | None |

## Known limits

- Admin changes take effect at once. The vault and desk have no timelock and the admin is a single key.
- An admin could register a malicious adapter and drain a vault. The floor binds the keeper, not the admin.
- The desk has no reserve. A loan underwater before liquidation is a loss for its lenders.
- When the price guard refuses a price, that collateral counts as zero and cannot be seized until the price returns.
- Vault and desk shares use a virtual offset, so inflating the share price costs an attacker far more than it takes.

## Secrets

The repository holds none. The testnet deploy makes fresh keys on every run. `KEEPER_SECRET` lives only with the host that runs the keeper.
