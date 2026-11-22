# Contributing to Snitch

Thanks for taking the time to contribute. Bug reports, documentation, protocol
improvements, and code are welcome.

## Before you start

- For a large change or a protocol change, open an issue first so we can agree
  on the approach.
- The files in `spec/` are the source of truth. Update the spec and its
  fixtures when changing protocol behavior, then keep the CLI, server, and
  integrations consistent with it.
- Keep secrets, real user data, and production credentials out of commits and
  issue reports. See [SECURITY.md](SECURITY.md) to report a vulnerability
  privately.
- Check the license in the directory you are changing. The CLI, integrations,
  and spec use Apache-2.0; the server uses AGPL-3.0.

## Set up and run checks

Run the checks for the areas you change. These commands use the existing
project tooling; server tests need the local MongoDB replica set described in
[`server/README.md`](server/README.md).

```sh
python3 spec/validate.py
python3 -m pip install -e 'cli[dev]'
python3 -m pytest cli/tests integrations/tests
```

For the web app:

```sh
cd web
npm install
npm test
npm run build
```

For the server, follow the local MongoDB setup in [`server/README.md`](server/README.md),
then run `npm test` and `npm run typecheck` from `server/`.

## Send a change

Open a pull request with a short description of the problem and the change.
Include the checks you ran, note any checks you could not run, and add or
update tests when behavior changes. Keep each pull request focused so it is
easy to review.
