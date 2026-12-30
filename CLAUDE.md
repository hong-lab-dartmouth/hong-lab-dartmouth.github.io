@AGENTS.md

## Claude Code

- Procedures that repeat are skills in `.claude/skills/`: `check-site`, `add-person`, `add-gallery-photo`, and `publish` (which only runs when asked for by name).
- Before a pull request for a visible change, have the `design-reviewer` agent (`.claude/agents/`) look at the screenshots. It only reads, and it reviews against DESIGN.md, not its own taste.
- For a visual change, read the screenshots in `.screenshots/` with the Read tool; do not describe a page you have not looked at.
