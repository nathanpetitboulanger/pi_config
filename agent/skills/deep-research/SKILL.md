---
name: deep-research
description: Conduct multi-layered web research on any topic, automatically discovering, extracting, and synthesizing information from multiple sources. Use when user asks to research deeply, investigate a topic thoroughly, or says "deep research", "creuse ce sujet", "recherche approfondie".
---

# Deep Research

## Quick start

```
User: "Creuse le sujet des LLMs open-source en 2026"

→ Phase 1: Discovery (3+ search angles)
→ Phase 2: Extraction (fetch top sources)
→ Phase 3: Deep dive (follow leads, check code)
→ Phase 4: Synthesis (structured report)
```

## Workflow

### Phase 1 — Discovery

Search the topic from **3–5 different angles** using `web_search`:
- Broad overview / state of the art
- Recent developments (filter by month/year)
- Technical details / benchmarks / comparisons
- Criticisms / limitations / alternatives
- Community / expert opinions

```
web_search({
  queries: [
    "topic overview 2026",
    "topic latest developments",
    "topic benchmarks comparison",
    "topic limitations criticisms",
    "topic expert analysis"
  ],
  includeContent: true,
  numResults: 8
})
```

Collect all unique source URLs. Prioritize: official docs, GitHub repos, academic papers, recognized experts, benchmarks.

### Phase 2 — Extraction

For each **top 3–5 sources** from Phase 1:
```
fetch_content({ url: "https://..." })
```

Extract key facts, figures, quotes. Store findings organized by source.

### Phase 3 — Deep dive (recursive)

For gaps identified in Phase 1–2:
- Search specific sub-topics or technical details
- Use `code_search` for implementation details / API docs
- Use `browser` if the source requires interaction (login, dynamic content, SPA)
- Follow citation chains from fetched content
- Compare conflicting information across sources

Repeat until coverage is sufficient or user says stop.

### Phase 4 — Synthesis

Produce a structured report:

```md
# [Topic] — Deep Research Report

## Executive Summary
[2–3 sentence overview of key findings]

## Key Findings
### Finding 1: [Title]
[Details with data points]
_Source: [source name] ([url])_

### Finding 2: [Title]
...

## Technical Details
[Architecture, benchmarks, comparisons, code examples]

## Current Landscape
[State of the art, major players, trends]

## Limitations & Open Questions
[What's unclear, debated, or unknown]

## Sources
| # | Source | URL | Relevance |
|---|--------|-----|-----------|
| 1 | ... | ... | Primary / Secondary |
```

## Rules

1. **Always cite sources** — every claim needs a URL reference
2. **Note confidence level** — mark uncertain findings with [uncertain]
3. **Flag contradictions** — if sources disagree, report both views
4. **Prefer primary sources** — official docs > blog posts > aggregators
5. **Include dates** — note when information was published
6. **Respect scope** — if research diverges, ask user before expanding
7. **Show progress** — indicate current phase during execution

## Advanced: Browser fallback

If `fetch_content` returns empty or insufficient content:
```
browser("open <url>")
browser("snapshot -i")
browser("click @ref")  # navigate to content
browser("screenshot")  # capture visual info
```
