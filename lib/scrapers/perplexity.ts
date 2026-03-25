/**
 * Stage 1: Discovery — Perplexity Sonar Pro
 *
 * Tiered query architecture:
 *   Tier 1 (Anchors, 9 queries) — run every day. 80% Claude Code focus
 *   (skills, hooks, MCP, Agent SDK, niche use cases), 10% OpenAI/Codex,
 *   10% general AI models and community signal.
 *
 *   Tier 2 (Rotating pool, 30 queries) — 5 selected per day on a 6-day cycle.
 *   80% Claude Code deep techniques + niche use cases, 10% OpenAI/Codex,
 *   10% business AI + general techniques.
 *
 * Total per run: 14 queries (~$2.10/day budget target).
 */

import { callSonar } from '../openrouter'
import { normalizeUrl } from '../dedup'

export interface DiscoveryResult {
  source_url: string
  title: string        // best-effort title extracted from URL
  context: string      // Sonar answer text for this query
  source_type: 'github' | 'web'
  query_used: string
  query_tier: 'anchor' | 'rotating'
}

// ─── Tier 1: Anchor Queries ────────────────────────────────────────────────
// Run every day. Time-sensitive; new signal appears daily.
// Core coverage: 80% Claude Code, 10% OpenAI/Codex, 10% general AI.

const ANCHOR_QUERIES = [
  // ── Claude Code (6 queries — 80% of anchors) ─────────────────────────────
  // Releases, features, official updates
  'Claude Code new release update hooks skills MCP plugins CLAUDE.md changelog 2026',
  // Projects, workflows, things people built with Claude Code
  'Claude Code project workflow real example developer built with showcase github 2026',
  // Skills, custom agents, Agent SDK
  'Claude Code skills custom agent Claude Agent SDK implementation production examples github 2026',
  // Hooks, lifecycle automation, advanced patterns
  'Claude Code hooks PreToolUse PostToolUse Notification automation lifecycle patterns examples 2026',
  // MCP servers, tool integration, plugins
  'Claude Code MCP server plugin tool integration setup production real-world examples github 2026',
  // Niche use cases, creative applications, unconventional workflows
  'Claude Code niche use case creative unconventional workflow business automation developer showcase 2026',

  // ── OpenAI / Codex CLI (1 query — 10%) ────────────────────────────────
  '"Codex CLI" OR "OpenAI Codex" OR "ChatGPT" new release update project built with developer 2026',

  // ── Model releases + general AI ──────────────────────────────────────
  'new AI model release GPT Gemini Claude Llama Qwen benchmark developer API 2026',

  // ── Community signal (Claude Code heavy) ──────────────────────────────
  '"Claude Code" skills hooks MCP project site:news.ycombinator.com OR site:reddit.com 2026',
]

// ─── Tier 2: Rotating Pool ─────────────────────────────────────────────────
// 29 queries. 5 selected per day on a ~6-day cycle.
// ~83% Claude Code (deep techniques + niche + applied), ~10% OpenAI/Codex, ~7% general.

// Claude Code is the primary editorial focus (80%). The triage agent
// evaluates quality; the queries just cast the net.
const ROTATING_QUERIES = [
  // ── Claude Code deep techniques (14 — ~80% of rotating) ──────────────
  'Claude Code hooks automation lifecycle pre-commit post-save real examples github',
  'Claude Code CLAUDE.md project memory custom instructions advanced patterns',
  'Claude Code MCP server custom tool integration setup production examples',
  'Claude Code skills plugins community collection curated github repository',
  'Claude Code slash commands custom prompts markdown template engineering',
  'Claude Code worktree isolation permission scoping advanced workflow patterns',
  'Claude Code Agent SDK custom agent loop background agents implementation github',
  'Claude Code settings.json permissions configuration best practices guide',
  'Claude Code multi-file editing refactoring large codebase patterns examples',
  'Claude Code CI/CD integration deployment automation pipeline examples github',
  'Claude Code testing automation test generation debugging workflow patterns',
  'Claude Code monorepo management workspace navigation advanced techniques',
  'Claude Code API integration external service connection automation examples',
  'Claude Code pair programming collaboration workflow productivity techniques 2026',

  // ── Claude Code niche use cases (7) ───────────────────────────────────
  'Claude Code unconventional creative use case automation real examples github',
  'Claude Code specific industry vertical real implementation business case',
  'Claude Code unexpected application non-obvious workflow developer showcase',
  'Claude Code small business niche automation specific problem solving examples',
  'Claude Code creative project unique application developer portfolio github',
  'Claude Code real-world case study specific business problem solved 2026',
  'Claude Code edge case unusual workflow production implementation story github',

  // ── OpenAI / Codex (3 — ~10%) ────────────────────────────────────────
  'Codex CLI agent autonomous coding workflow parallel task orchestration',
  'OpenAI API ChatGPT developer tool integration new feature update 2026',
  'Codex CLI real-world project use case autonomous coding showcase github',

  // ── Claude Code business + applied (3) ────────────────────────────────
  'Claude Code business process automation workflow practical implementation guide',
  'Claude Code document processing data extraction classification examples github',
  'Claude Code back-office workflow automation small business practical examples',

  // ── General AI techniques (2) ─────────────────────────────────────────
  'agentic loop prompt design pattern real implementation examples',
  'autonomous AI agent framework new release github stars 2026',
]

// ─── Build today's query list ──────────────────────────────────────────────

function getTodaysQueries(): string[] {
  const dayOfYear = Math.floor(
    (Date.now() - Date.UTC(new Date().getUTCFullYear(), 0, 0)) / 86_400_000
  )
  const poolSize = ROTATING_QUERIES.length // 49
  const perDay = 5
  const offset = (dayOfYear * perDay) % poolSize

  // Wrap around the pool so we never go out of bounds
  const rotating = offset + perDay <= poolSize
    ? ROTATING_QUERIES.slice(offset, offset + perDay)
    : [
        ...ROTATING_QUERIES.slice(offset),
        ...ROTATING_QUERIES.slice(0, (offset + perDay) - poolSize),
      ]

  return [...ANCHOR_QUERIES, ...rotating]
}

// ─── Main discovery function ───────────────────────────────────────────────

const MAX_DISCOVERY_URLS = 80

export async function runDiscovery(): Promise<DiscoveryResult[]> {
  const queries = getTodaysQueries()
  const results: DiscoveryResult[] = []
  const seenUrls = new Set<string>()

  console.log(`  Discovery: ${ANCHOR_QUERIES.length} anchors + 5 rotating (day offset ${Math.floor((Date.now() - Date.UTC(new Date().getUTCFullYear(), 0, 0)) / 86_400_000) % 10} of 10-day cycle)`)

  // Run in batches of 5 to respect Sonar rate limits
  for (let i = 0; i < queries.length; i += 5) {
    const batch = queries.slice(i, i + 5)
    const settled = await Promise.allSettled(
      batch.map(query =>
        callSonar(query).then(r => ({ ...r, query }))
      )
    )

    for (const result of settled) {
      if (result.status !== 'fulfilled') {
        console.error('Sonar query failed:', result.reason)
        continue
      }

      const { answer, citations, query } = result.value
      const tier: 'anchor' | 'rotating' = ANCHOR_QUERIES.includes(query) ? 'anchor' : 'rotating'

      for (const url of citations) {
        if (results.length >= MAX_DISCOVERY_URLS) break
        if (!url.startsWith('http')) continue
        const normalized = normalizeUrl(url)
        if (seenUrls.has(normalized)) continue
        seenUrls.add(normalized)

        results.push({
          source_url: url,
          title: extractTitleFromUrl(url),
          context: answer.slice(0, 3000),
          source_type: url.includes('github.com') ? 'github' : 'web',
          query_used: query,
          query_tier: tier,
        })
      }
    }

    // Pause between batches
    if (i + 5 < queries.length) {
      await new Promise(r => setTimeout(r, 1200))
    }
  }

  return results
}

// ─── URL title extraction ──────────────────────────────────────────────────

function extractTitleFromUrl(url: string): string {
  try {
    const { hostname, pathname } = new URL(url)
    const parts = pathname.split('/').filter(Boolean)

    // GitHub: show owner/repo
    if (hostname === 'github.com' && parts.length >= 2) {
      return `${parts[0]} / ${parts[1]}`
    }

    // Reddit: show post title from path
    if (hostname.includes('reddit.com') && parts.length >= 4) {
      return decodeURIComponent(parts[4] || parts[parts.length - 1])
        .replace(/[-_]/g, ' ')
    }

    // General: last meaningful path segment
    const last = parts[parts.length - 1] || hostname
    return decodeURIComponent(last)
      .replace(/[-_]/g, ' ')
      .replace(/\.[^.]+$/, '')
      .slice(0, 80)
  } catch {
    return url.slice(0, 80)
  }
}
