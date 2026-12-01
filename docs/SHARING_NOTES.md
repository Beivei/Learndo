# Sharing and local test notes

This copy preserves the accepted mobile features, the API source, and all 27 migrations. Production deployment materials and historical verification artifacts are intentionally outside the shared project.

| Area | Change in the shared copy |
| --- | --- |
| Defense points | The `DemoCredit` enum value, fixed reference, transaction logic, and synthetic tests remain. The two account addresses, production entry point, and owner-side grant script were excluded. The sample accounts, Shop balances, and all other database rows are absent. |
| Android signing | The original signing identity and credentials were excluded. The signing preflight reads a locally supplied identity file only where required. Its automated test uses an inert fixture. Android's normal debug signing uses the developer's own key. |
| HTTPS and discovery | Study hostnames, service identifiers, and public-only certificate fixtures replace the deployed identities and trust roots. The certificate fixture private keys were discarded. Windows discovery source remains available, along with a sample identity. Deployment launchers, activation approvals, and evidence are excluded. |
| Local configuration | The study build uses a separate .NET user-secrets scope. Owner-specific paths and mailbox addresses were replaced with study paths or reserved example domains. Email and student authentication are disabled in the local example configuration. |
| Development tools | The mobile check script uses local npm dependencies. Owner-specific deployment, backup, diagnostic, and historical test tools were omitted. |

## Running backend integration tests

The backend test host requires an explicitly selected, disposable local MySQL schema with all migrations applied. Use a schema whose name starts with `learndo_auth` at loopback, and a dedicated account whose name starts with `ld_auth`. Set three environment variables in the shell running the test project.

- `LEARNDO_AUTH_TEST_DATABASE` is the exact isolated schema name.
- `LEARNDO_AUTH_TEST_CONNECTION` is the matching local connection string.
- `LEARNDO_AUTH_TEST_LEDGER` is an absolute path to `test-fixtures.jsonl` inside an existing local scratch directory. This file tracks fixture ownership for cleanup.

The fixture host uses its own mail transport and screening results. It refuses the original production schema. Use a scratch schema even if you only want to run one integration test.

## Authenticated Android

An authenticated native build needs a backend you control, your own signing identity, and a server certificate whose hostname and chain match what the app trusts. Generate and store those resources outside the repository. The study certificates let contributors inspect and test the trust wiring offline. For a running server, replace the study trust fixtures and fingerprint references with public trust material corresponding to a certificate you own. Keep private keys out of Git.

The Windows advertiser also requires a matching local identity and explicit activation approval. The phone can browse the non-authenticated demo without the advertiser or a live server. The shared source does not reproduce the accepted signed APK or its live discovery configuration.


## Verification snapshot

TypeScript, the two API build profiles, and offline EF migration SQL generation passed. The full mobile test run passed 839 of 845 tests. The six failures also reproduced with the original test files in `home-native-corrections.test.cjs` and `student-features.test.cjs`. In the backend run, 192 passed and 139 were skipped without a disposable MySQL database. One unchanged schema test, `AuthenticationSchemaTests.All_old_columns_indexes_foreign_keys_and_catalog_seed_rows_are_unchanged`, still expects entities and columns that the retirement migrations removed.
