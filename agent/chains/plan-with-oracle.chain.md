---
name: plan-with-oracle
description: Scout the code, draft an implementation plan, then challenge it with Oracle before editing.
---

## scout
phase: Context
label: Scout
as: scout_report
progress: true

Scout the codebase for this task:

{task}

Return relevant files, flows, risks, and the best next investigation step.

## architect
phase: Planning
label: Architecture Plan
as: architecture_plan
progress: true

Create a minimal, testable implementation plan for the original task:

{task}

Use this scout report:

{outputs.scout_report}

Do not edit files.

## oracle
phase: Challenge
label: Oracle Review
progress: true

Challenge this plan before implementation.

Original task:
{task}

Scout report:
{outputs.scout_report}

Plan:
{outputs.architecture_plan}

Identify hidden assumptions, risky edits, missing tests, and whether worker should proceed.
