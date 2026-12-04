---
name: plan
description: Spawn a concise visual-explainer technical plan in the interactive Plan Studio (Figma pins + GitHub PR review) backed by .loop/plans/<slug>/. Use when planning a change or when the user types /shiploop:plan.
argument-hint: "<topic or task>"
---

`${CLAUDE_SKILL_DIR}` is this skill's base directory. Run every command from the project root.

1. Ground every current-state claim in real codebase paths (`path:line`). Never invent facts; mark unknowns `OPEN`.
2. Write `.loop/plans/<slug>/plan.md` (concise summary) and `.loop/plans/<slug>/plan.html` using `visual-explainer` planner mode (`base.md` CSS + print CSS, max 2 sentences per paragraph, SVG diagrams first, tables/checklists).
   - Format any open questions as `<div class="open-question" data-qid="q-...">` cards with `.oq-head` (`.badge.open.oq-badge` + `.oq-title-text`) and 2–3 `<label class="oq-opt"><input type="radio" ...></label>` choices inside `.oq-options`; Plan Studio automatically adds the 4th custom-answer input and persists answers to `review.json` + `feedback.md`.
3. Render-check `.loop/plans/<slug>/plan.html` at 390px and 1280px (plus dark mode) if headless Chromium is available.
4. Launch `node "${CLAUDE_SKILL_DIR}/../../scripts/plan-studio.mjs" serve .loop/plans/<slug> --wait` as a background command (add `--lan` if remote/multiplayer access is requested). Report the live URL and `.loop/plans/<slug>/` store path.
5. When the background `--wait` command exits (or the user asks to apply feedback), read the printed `feedback.md` (or run `node "${CLAUDE_SKILL_DIR}/../../scripts/plan-studio.mjs" summary .loop/plans/<slug>`). Revise `plan.html` and `plan.md` if `CHANGES_REQUESTED` (open tabs auto-refresh via SSE), or proceed to build once `APPROVED`.

Topic: $ARGUMENTS
