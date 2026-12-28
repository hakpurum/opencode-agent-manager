# Contributing

## Development setup

1. Install Node.js 22 or later.
2. Run `npm ci`.
3. Run `npm run watch` while developing.
4. Press `F5` in VS Code to launch an Extension Development Host.

## Checks

Run all checks before opening a pull request:

```text
npm run check-types
npm run lint
npm test
npm run package:vsix
```

## Pull requests

- Keep changes focused and describe the user-visible behavior.
- Add or update tests for behavior changes.
- Preserve English and Turkish localization.
- Do not commit secrets, generated VSIX files, or VS Code test downloads.
- Update `README.md` and `CHANGELOG.md` when behavior or release notes change.

## Reporting issues

Include your VS Code version, extension version, operating system, OpenCode version,
and a minimal agent frontmatter example. Remove tokens, private paths, and other sensitive data.
