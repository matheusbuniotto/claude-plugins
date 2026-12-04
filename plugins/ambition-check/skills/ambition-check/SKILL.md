---
name: ambition-check
description: "Challenge a plan, task or prompt for under-ambition along altitude, depth and range, then propose a bolder version that still ships, with its cost and a recommendation. Use when the user says \"challenge this plan\", \"is this ambitious enough\", \"think bigger\" or \"ambition check\", or before committing to a scoped-down plan for work done with a model. Skip for quick factual questions, pure speed-ups of a settled task, and hard-constrained work (hotfix, incident, fixed deadline) unless the user asks."
argument-hint: "<plan, request or prompt to challenge>"
---

Run an **ambition check** on the plan or request below. The lens comes from Felix Rieseberg's essay (see Source): ambition has four types, Speed, Altitude, Depth and Range. Speed (same work, less time) is the default; this check looks only at the other three. The output is a concrete, bolder plan the user can ship, never a pep talk.

## When to use

- A plan or prompt is about to be executed and reads as one task, not an outcome ("fix this crash", "make the slides", "add a CSV export").
- The user asks to think bigger, or wants a second opinion on scope.
- A model will do the work: a bolder version is cheap to try because models do more than people assume.

## Steps

1. **Restate** the request in one line, then name the outcome it serves. Done when you can write "they asked for X so that Y".
2. **Diagnose**: run every item in the Checklist against the request. For each hit, write one line: the item, and the evidence in the request. Done when every item is marked hit, miss or n/a.
3. **Propose** one bolder version per axis that hit (at most three). Each one is a rewritten request the agent could start now, with a first slice that ships alone. Prefer "run it beside the current one" over "replace it".
4. **Price** each proposal: extra time, data or access it needs (crash reports, raw logs, a machine to reproduce on, connectors), and what could go wrong. Name the outside judge that will show it worked.
5. **Recommend** one option, the original included, and hand the choice back to the user. Proceed only after the user picks.

## Checklist

Each item is an essay heuristic turned into a question. Ask all of them.

### Altitude: aim at the outcome, not the task

- [ ] **Goal beyond the goal.** What do you want to happen next, after this is done? ("Fix this crash" becomes "keep our apps crash-free".)
- [ ] **Meeting tell.** Will people meet to discuss this work? Then aim at the decision that meeting should reach.
- [ ] **Durable workflow.** Could this be a standing job instead of task after task, and what access would the model need to run it alone (fetch reports, map versions to commits, reproduce and verify)?
- [ ] **Redesign the ritual.** Does the artifact exist only because analysis used to be expensive for humans? Then design a better mechanism, back-test it on your own history, and run it beside the old one.

### Depth: do it the way the best in the field would

- [ ] **Expert instruments.** Is the plan using the methods top professionals use (databases, statistical models, profilers), or only their vocabulary (markdown tables)?
- [ ] **Unreasonable goal.** Is the target merely sufficient? Set an unreasonable one (10s to 200ms, not 5s) and treat it as solvable.
- [ ] **Rawest material.** Does the work start from data someone already digested? Start from the raw source instead.
- [ ] **Challenge what you know.** Which belief does the plan take for granted? Ask for an adversarial check against raw data ("we believe churn is an onboarding problem; reproduce that").
- [ ] **New knowledge.** Once deep in the data, can the work find a blind spot and show it predicts on data it has not seen?
- [ ] **Outside judge.** What, other than the model or the user, shows the result is right? Prefer a tool the model can run for immediate feedback.

### Range: draw on fields the task does not obviously need

- [ ] **Nouns to verbs.** Rewrite the deliverable as what it does ("a deck" becomes "getting busy people to believe a cause-and-effect story and decide under uncertainty in 30 minutes"). Which fields own those verbs?
- [ ] **Assemble the crew.** If the stakes were enormous, who would be on the team, including a red team (short seller, forensic accountant)? Take their methods: what each one *does*, never how each one *writes*.

### Self-efficacy: is the scope capped by belief, not by constraint?

- [ ] **Believed impossible?** Is something left out only because it seems impossible (Dantzig solved two open problems believing they were homework)?
- [ ] **Precedent.** Has someone already done the bolder version (the four-minute mile fell again 46 days after Bannister)? Cite it.
- [ ] **Permission to fail.** Can the bold part be framed as a cheap experiment that may fail ("just a hobby, won't be big")?

## Output template

```markdown
**Ask:** <one line> → **outcome:** <what it is for>

**Under-ambition found**
- <axis> / <checklist item>: <evidence from the request>

**Bolder options**
1. <axis>: <rewritten request> · first slice: <what ships first>
   - Cost/risk: <time, data, access, failure mode>
   - Judge: <what outside the model shows it worked>

**Recommendation:** <option N or the original>, because <reason>.
Pick: original / 1 / 2 / 3?
```

## Anti-patterns

- **Bigger instead of deeper.** Every proposal traces to a checklist hit; a proposal with no hit is scope inflation, so drop it.
- **Ignoring constraints.** Real deadlines, budgets and missing access stay fixed; price them in step 4 and shrink the first slice to fit.
- **Wrong fit for altitude.** Altitude suits outcome-driven work; for creative work lean on depth and range. "Go make money" is still beyond reach.
- **Role play.** The crew supplies methods and fields; the transcript stays plain.
- **Self-grading.** The judge is a test, tool, dataset or person, never the model's own opinion.
- **Deciding for the user.** End on the choice; the user picks the scope.

## Source

Distilled from Felix Rieseberg, "How to be more ambitious: A tutorial for humans with models" (October 2026): https://felixrieseberg.com/how-to-be-more-ambitious-a-tutorial-for-humans-with-models/. The four types, all checklist examples and the self-efficacy hacks are his; the steps and template are this skill's.

Request: $ARGUMENTS
