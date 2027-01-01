# Setting up a PC for the squad

## Team file and asks with the local model (4z8: not done; it is off)
It reads and writes none of these files. It would need, in the program that runs it (it has no settings.json): at the start of a chat, run `.claude/hooks/team-part.mjs` and put what it prints before the first message; give each message of the owner to `.claude/hooks/keep-said.mjs --account local` on stdin as `{"session_id","cwd","prompt"}`; and, if it is to claim or close, a tool that runs `claim.mjs` and `done.mjs`.

The hooks for the other chats: `chat-hooks.mjs`, explained in `squad/hooks/README.md`.
