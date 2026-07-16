---
name: review-stack
description: Run independent review perspectives over the current change: correctness, tests, security, then Oracle synthesis.
---

## reviewer
phase: Review
label: Correctness Review
as: correctness_review
progress: true

Review the current diff or implementation for this task:

{task}

Focus on correctness, regressions, simplicity, and project fit. Do not edit files.

## tester
phase: Review
label: Test Review
as: test_review
progress: true

Review test coverage for this task and current diff:

{task}

Do not edit files in this review-stack chain. Identify missing tests and the smallest validation commands to run.

## security
phase: Review
label: Security Review
as: security_review
progress: true

Review the current diff or implementation for security risks related to this task:

{task}

Do not edit files.

## oracle
phase: Synthesis
label: Final Synthesis
progress: true

Synthesize the independent reviews into a concise fix/no-fix recommendation.

Original task:
{task}

Correctness review:
{outputs.correctness_review}

Test review:
{outputs.test_review}

Security review:
{outputs.security_review}

Return must-fix items first, then optional improvements.
