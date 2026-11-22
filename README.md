<p align="center">
  <img src="web/public/icons/snitch-mark-192.png" width="96" alt="Snitch logo">
</p>

# Snitch

[![npm](https://img.shields.io/npm/v/snitch-tool)](https://www.npmjs.com/package/snitch-tool)

Snitch is a public, hosted alerting service for autonomous agents. Users
install the `snitch` CLI on their computers, sign in through a browser,
and receive alerts as web push notifications (phone or browser PWA) or by
email. All routing decisions happen on the server; the CLI queues events
locally and sends them. v1 is hosted only.

This repository is organized so that **every module is built from the files
in `spec/` alone**.

## Quick start (npm)

The CLI package is named `snitch-tool`
(prebuilt binaries per platform, e.g. `snitch-tool-darwin-arm64` — no
Python required). The hosted app lives at
https://agentwatch-web-ten.vercel.app.

For a local install from this checkout, use `pipx install ./cli`.

```sh
npm i -g snitch-tool      # installs the `snitch` command
snitch login              # prints a link — approve it in the PWA
snitch install-service    # persistent daemon (or: snitch daemon)
snitch init               # seeds AGENTS.md so agentic tools use it
snitch run --name demo -- python3 train.py
```

`snitch init` writes the instruction block into `AGENTS.md` (read by
Codex, Copilot, Cursor, Devin, Aider, Windsurf, …). Use `--agents
copilot,claude,gemini` to also write tool-specific files, and `--global` to
merge it into `~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`, `~/.gemini/GEMINI.md`
so it applies to every repo on the machine.

That's it: exits report `done`/`failed`, deadline overruns report
`timed_out`, silent runs report `stalled`, and `snitch ask`/`done` inside
any agent or script send blocking questions and completions to your phone.

### Answer from your phone

Phone alerts stay on until you turn them off in the app. Returning to your
computer or leaving alerts enabled for hours does not switch them off.

```sh
snitch ask --wait "Which database should I use?" \
  --option "PostgreSQL" --option "SQLite" --allow-text
```

Tap the alert, sign in to the PWA, choose an option or type a reply, and submit.
The command polls every three seconds and returns a single JSON result to the
agent. `status: "answered"` is the only successful result. Plain `ask` remains
notification-only. Questions expire after 30 minutes (`--timeout 2h` overrides
this, up to 24 hours). No-options questions accept text automatically.

The question ID and recovery command are printed on stderr before transmission.
If your harness times out its shell tool, use `snitch wait <question_id>` on
the same enrolled machine. Terminating the waiter preserves the question for
recovery; it does not approve or cancel the decision. The machine must have
internet access to retrieve an answer. Harness execution deadlines still apply.
Mobile answering requires full privacy mode because question and option text
are sent after local redaction; metadata mode refuses the request.

The PWA distinguishes “Answer saved—waiting for Snitch” from “Retrieved by
Snitch.” Retrieval does not prove that the model acted on the reply. Native
harness question dialogs and tool-execution permission prompts are not captured.

Prebuilt npm binaries support macOS (arm64/x64), Linux (x64/arm64), and
Windows (x64). You can also use `pipx install ./cli` from a checkout or
`npx snitch-tool` for one-off runs.

In Windows Terminal, use a PowerShell or Command Prompt profile. After
`snitch login`, run `snitch daemon` in a separate tab to deliver alerts. Use
`python` in place of `python3` if that's your Python command. See the
[Windows setup guide](cli/README.md#windows-terminal).

## Upgrading from AgentWatch

The CLI command is now `snitch`; `agentwatch` remains an alias after installing
the new package. For an npm upgrade, run `npm uninstall -g agentwatch-tool`
before installing `snitch-tool` so the packages do not claim the same command.
Uninstalling the package preserves configuration and queued events.
New macOS and Linux installs use `~/.config/snitch` and `~/.local/share/snitch`.
Windows uses `%LOCALAPPDATA%\snitch`.
Existing AgentWatch configuration, machine keys, queued events, and background
service files are reused when the corresponding Snitch location does not exist.
Run `snitch install-service` to update an existing service's executable, then
follow the printed restart/start commands.

Environment variables now use `SNITCH_`; existing `AGENTWATCH_` settings remain
supported, with the new names taking precedence. Run `snitch init` (and
`snitch init --global` if previously used) to replace old instruction blocks.

The deployed URLs, GitHub repository URL, `X-AgentWatch-Protocol` header,
`aw_` machine-key format, browser storage IDs, and notification message IDs retain their existing values
so installed clients and enrolled devices continue to work.

## Layout

| Path | Contents | License |
|---|---|---|
| [`spec/`](spec/) | The protocol specification — the source of truth for all modules | Apache-2.0 |
| [`cli/`](cli/) | The `snitch` CLI (wraps agents, queues and sends events) | Apache-2.0 |
| [`integrations/`](integrations/) | Agent integrations and wrappers | Apache-2.0 |
| [`server/`](server/) | The hosted server: API, routing, push, email | AGPL-3.0 |

## The spec

- [`spec/SPEC.md`](spec/SPEC.md) — the rules, in plain language
- [`spec/api.md`](spec/api.md) — every endpoint, auth, request, response, errors
- [`spec/VERSIONING.md`](spec/VERSIONING.md) — protocol version policy
- [`spec/DECISIONS.md`](spec/DECISIONS.md) — which rules are user-specified vs. defaults
- [`spec/schemas/`](spec/schemas/) — JSON Schemas (2020-12) for events, signals, heartbeats, and FCM data payloads
- [`spec/redaction.json`](spec/redaction.json) — sender-side secret-redaction patterns
- [`spec/routing-cases.json`](spec/routing-cases.json) — normative routing test cases
- [`spec/fixtures/scenarios/`](spec/fixtures/scenarios/) — scripted fake agents for CLI conformance
- [`spec/conformance/README.md`](spec/conformance/README.md) — how third-party implementations run the cases
- [`spec/validate.py`](spec/validate.py) — structural validator (stdlib only)

Validate the spec artifacts:

```
python3 spec/validate.py
```

## Security

See [SECURITY.md](SECURITY.md).

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup,
checks, and pull request guidance.
