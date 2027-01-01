# Hooks for a chat of the owner (4z8)
Off until a settings file names them. All are silent in the squad's own chats (`SQUAD_ACCOUNT`: the runner and the Hub see to those), outside this project, and when anything is wrong (but the team part says in one line that it could not be read); they end within 4 seconds and never stop a message.

| When | Script | What |
|---|---|---|
| A chat starts | `.claude/hooks/team-part.mjs` | prints "Every account, every new chat" of the newest `docs/waves/TEAM.md` and the claims; one line when it cannot |
| A chat starts | `squad/hooks/unwritten.mjs` | what the owner said in any chat and nobody marked as written down |
| The owner writes | `.claude/hooks/keep-said.mjs` | keeps the message, with time, account and chat, in `squad/state/<account>/said.jsonl` of the handoff folder, never in a checkout |
| The owner writes | `squad/hooks/unwritten.mjs` | what is still open from this chat (five newest, one line each) |

A message is open until its words stand in `docs/private/ASKS.md` (`log-ask.py` puts them there) or somebody runs `node squad/hooks/unwritten.mjs done <key>`. `list` shows all.

## Turning them on
`node squad/setup/chat-hooks.mjs <settings.json> --account <name> --remind --from <a checkout that stays> --dry`, then without `--dry`; `--remove` takes them out. It keeps everything else and makes a copy first.

By hand:

In `hooks` of `.claude/settings.json` (every account with this checkout) or `.claude/settings.local.json` (one checkout), beside what is there:

```json
"SessionStart": [
  { "hooks": [
    { "type": "command", "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/team-part.mjs\"", "timeout": 10 },
    { "type": "command", "command": "node \"$CLAUDE_PROJECT_DIR/squad/hooks/unwritten.mjs\"", "timeout": 10 }
  ] }
],
"UserPromptSubmit": [
  { "hooks": [
    { "type": "command", "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/keep-said.mjs\"", "timeout": 10 },
    { "type": "command", "command": "node \"$CLAUDE_PROJECT_DIR/squad/hooks/unwritten.mjs\"", "timeout": 10 }
  ] }
]
```

- A checkout that already runs `save-said.mjs` or `chat-start.mjs` of the handoff folder: take `save-said.mjs` out, or each message is kept twice, in two files. `chat-start.mjs` also prints the handoff note; keep it and leave `team-part.mjs` out, or the team part comes twice.
- Then start a new chat, write one line, write a second: the second one brings the reminder of the first.

Tests: `node --test squad/hooks/unwritten.test.mjs squad/runner/test/chat-hooks.test.mjs squad/setup/test/chat-hooks.test.mjs`
