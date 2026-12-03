# Mono Dash XY engineering review — 2.0

## Scope and verified evidence

The 2.0 CI run #15 failed one widget test: action buttons were intentionally enlarged from 34 to 40 logical pixels while the old test asserted 34. Twenty-four other tests passed. Update the size contract, preserving the interaction and glass-quality checks. Subsequent CI must pass before distribution.

## Changes in this review

- Dashboard: generation guards for obsolete async results, independent rate baseline on monitor option changes, bounded chronological graph history, invalid-number handling, explicit stale data indicator, lower chart tick rate in eco mode.
- Docker: single list revision for initial load, refresh, filtering and pagination; typed parallel requests instead of dynamic casts; no stale poll writes during list changes; deduplicate pagination; preserve last good stats on optional stats failure.
- Networking: reuse the deterministic same-second authentication signature; invalidate on key changes; identity-scoped bounded endpoint preference cache; invalidate removed server's clients and snapshots.
- File UI: check widget lifetime in deferred focus updates and clamp restored scroll offsets.
- Tests: history bounds, clock changes, non-finite rates, endpoint cache lifecycle and authorization errors.

## Remaining risks and measurement plan

No whole-app 100x speedup is claimed. Network, device, rendering and server latency require separate measurements. Compare baseline and candidate Release/profile builds on the same iOS device and server datasets (1, 10, 100 servers; 20, 200, 2000 containers and files). Record p50/p95 time to first usable content, request counts, memory peak, frame build/raster time, energy and package size. Stress rapid server/filter changes, offline recovery, long-running polling, navigation, file transfers, and app background/foreground transitions. Never auto-retry destructive mutations. Test signing-dependent widgets and iCloud independently. Retain the existing Flutter/1Panel architecture until measurement justifies a migration; a native rewrite has major regression risk. Full file transfer, storage synchronization, signing and native visual audits remain open. No unverified dead-code deletion.

## Release gates

Run static analysis, unit/widget tests, iOS Release compilation and IPA packaging/identity checks. Real-device UI and integration tests are separate gates not satisfied by compilation.
