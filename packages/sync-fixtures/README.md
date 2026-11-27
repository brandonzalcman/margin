# Sync fixtures

Example files in the iCloud sync format (`docs/icloud-sync.md`). The desktop tests
(`apps/desktop/app/test/marginIcloud.test.ts`) and the iOS tests (`MarginKitTests`) both decode these, so the two
sides stay in step. `notes-hash.json` checks that SHA-256 over NFC text matches on both. An upload's `template` and the `setTemplate` op are
Margin additions (note types) that the Mac reads in `app/src/main/margin/`.
