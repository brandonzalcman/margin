# Contributing to Margin

Thanks for helping. Issues and pull requests are both welcome.

## Before you start

- **Bugs:** open an issue with your Mac's model, your macOS version, Margin's version (Margin → About), and what you
  did, what you expected and what happened instead. Please leave out anything from your own meetings.
- **Features:** open an issue first, so we can agree on the shape before you write the code.

## Making a change

- Keep close to Yogurt. `apps/desktop` is a fork of [Yogurt](https://github.com/FrigadeHQ/yogurt), and new desktop
  code goes in `apps/desktop/app/src/main/margin/` and `apps/desktop/app/src/renderer/src/margin/`, so upstream fixes
  keep merging cleanly. A fix that belongs in Yogurt itself is better sent there.
- Keep it private. Nothing a person records, types or says may leave their devices, apart from sync through their own
  iCloud Drive.
- Follow the design system in [`design/`](design): ink for the person's words, grey for Margin's, orange only for live
  audio.
- Run the checks before you open the pull request:

  ```bash
  cd apps/desktop && pnpm -r typecheck && pnpm -r test
  ```

  ```bash
  cd apps/ios/MarginKit && swift test
  ```

## The README screenshots

They come from made-up meetings in a throwaway profile, never from a real one. After `npx electron-vite build` in
`apps/desktop/app`:

```bash
TZ=Australia/Melbourne MARGIN_README_SHOTS=../../../docs/assets npx playwright test e2e/marginReadmeScreenshots.spec.ts
```

By contributing, you agree that your work is released under the [MIT licence](LICENSE).
