# Contributing

Thank you for helping. Bug reports, fixes, documentation and new ideas are all welcome.

## Before you start

- **Found a security problem?** Do not open an issue or a pull request. Follow [SECURITY.md](SECURITY.md).
- **Small fix?** Send a pull request straight away.
- **Larger change or a new feature?** [Open an issue](https://github.com/redbricksoftware/kineticflux-web/issues) first, so that we can agree on the approach before you put work into it.

## Set up and check your change

Use Node.js 26. Fork the repository, make a branch from `main`, and run:

```bash
npm ci
npm run typecheck
npm run lint
npm test
npm run build
```

These are the checks to run before you open the pull request.

## Pull requests

- Keep each pull request to one subject, and say what it changes and why.
- Add a test that fails without your change, when the change can be tested.
- Update the README when behaviour or settings change.
- Never commit real keys, passwords or customer data. Use invented values in tests.
- CI may wait for a maintainer to approve it on your first pull request.

## Contributor agreement

Before we can merge your contribution, you need to accept the [contributor agreement](CONTRIBUTOR-AGREEMENT.md) by ticking the box in your pull request. Please read it first. In short: once merged, your contribution and its copyright belong to Red Brick Software. We credit you in this repository, but not in the product. You may add your name to [CONTRIBUTORS.md](CONTRIBUTORS.md) in the same pull request.
