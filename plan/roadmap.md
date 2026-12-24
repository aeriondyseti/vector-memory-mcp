# Roadmap

Work Kevin has committed to. An item leaves when it lands on the trunk; `CHANGELOG.md` says what was done.

## Now

### session-start-hook-matcher

The plugin loads the waypoint in a new session. Branch: `fix/session-start-hook-matcher`.

## Next

### retire-classic-hooks

Kevin, 2026-12-24: "Get rid of the classic hooks, and migrate the pretty outputs to the new hooks and make sure they are
accurate." To start once `session-start-hook-matcher` is done.

The classic hooks are the command scripts in `plugin/hooks/scripts/`; the new ones are the mod in `plugin/hooks/mods/`. The
debt items `stale-lock-hides-new-server`, `session-start-waits-for-indexing` and `hook-indexing-path-on-windows` are about
those scripts, so settle each one here: fixed by the move, or still true of the new code.

Done when (drafted by an agent; Kevin confirms them before it starts):

- `plugin/hooks/hooks.json` registers no command hook, and `plugin/hooks/scripts/` is gone.
- A new session and `/clear` still load the waypoint and index conversations by the rules in force now.
- The "Vector Memory" box is shown by the mod, and says what happened: a waypoint loaded, declined, not offered or not
  found, conversations indexed, or what failed.
- README, `docs/design.md` and `AGENTS.md` no longer describe the scripts, and say what a Claude Code without mods gets.
