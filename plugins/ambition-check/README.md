# ambition-check

A Claude Code skill that challenges a plan or request for under-ambition and proposes a bolder version you can still ship.

It checks the request against three types of ambition from Felix Rieseberg's essay:

- **Altitude**: aim at the outcome, not the task.
- **Depth**: do it the way the best in the field would.
- **Range**: draw on fields the task does not obviously need.

For each gap it finds, it returns a rewritten request with a first slice that ships alone, its cost and risk, an outside judge, and a recommendation. You pick the scope.

## Install

```
/plugin marketplace add matheusbuniotto/claude-plugins
/plugin install ambition-check@matheus-plugins
```

## Use

```
/ambition-check add a CSV export button to the reports page
```

The skill also triggers on phrases like "challenge this plan", "is this ambitious enough", "think bigger" and "ambition check".

## Test

```
bash plugins/ambition-check/tests/test.sh
```

## Credit

All ideas come from Felix Rieseberg, ["How to be more ambitious: A tutorial for humans with models"](https://felixrieseberg.com/how-to-be-more-ambitious-a-tutorial-for-humans-with-models/). This plugin only turns them into a checklist an agent can run.
