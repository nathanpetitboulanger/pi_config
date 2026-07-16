import { type BrowserContext } from "playwright";
import { CDP_PORT } from "./services.js";

// ── Types ──────────────────────────────────────────────────

export interface ResetInfo {
	remainingHuman: string; // e.g. "4h 45m", "2d 14h"
	renewalDate: string; // e.g. "Apr 24, 15:57"
}

export interface QuotaData {
	service: string;
	quick?: number; // % used
	weekly?: number; // % used
	monthly?: number; // % used
	quickReset?: ResetInfo;
	weeklyReset?: ResetInfo;
	monthlyReset?: ResetInfo;
}

// ── Helpers ────────────────────────────────────────────────

function formatDuration(ms: number): string {
	if (ms <= 0) return "< 1m";
	const totalMin = Math.floor(ms / 60000);
	const days = Math.floor(totalMin / 1440);
	const hours = Math.floor((totalMin % 1440) / 60);
	const mins = totalMin % 60;
	if (days > 0) {
		if (hours > 0) return `${days}d ${hours}h`;
		return `${days}d`;
	}
	if (hours > 0) return `${hours}h ${mins}m`;
	return `${mins}m`;
}

function formatDate(date: Date): string {
	const months = [
		"Jan", "Feb", "Mar", "Apr", "May", "Jun",
		"Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
	];
	const m = months[date.getMonth()];
	const d = date.getDate();
	const hh = String(date.getHours()).padStart(2, "0");
	const mm = String(date.getMinutes()).padStart(2, "0");
	return `${m} ${d}, ${hh}:${mm}`;
}

function makeResetInfo(resetAtMs: number): ResetInfo {
	const resetAt = new Date(resetAtMs);
	const remaining = resetAtMs - Date.now();
	return {
		remainingHuman: formatDuration(Math.max(0, remaining)),
		renewalDate: formatDate(resetAt),
	};
}

/** Parse French duration text like "5 heures 0 minutes", "2 jours 14 heures" */
function parseFrenchDuration(text: string): number | null {
	let ms = 0;
	let matched = false;
	const dMatch = text.match(/(\d+)\s*jours?/i);
	const hMatch = text.match(/(\d+)\s*heures?/i);
	const mMatch = text.match(/(\d+)\s*minutes?/i);
	if (dMatch) {
		ms += parseInt(dMatch[1]) * 86400000;
		matched = true;
	}
	if (hMatch) {
		ms += parseInt(hMatch[1]) * 3600000;
		matched = true;
	}
	if (mMatch) {
		ms += parseInt(mMatch[1]) * 60000;
		matched = true;
	}
	return matched ? ms : null;
}

/** Wait up to `timeoutMs` for a promise to resolve to a truthy value */
async function waitForValue<T>(getter: () => T | undefined, timeoutMs = 5000): Promise<T | undefined> {
	const start = Date.now();
	while (Date.now() - start < timeoutMs) {
		const val = getter();
		if (val !== undefined && val !== null) return val;
		await new Promise((r) => setTimeout(r, 300));
	}
	return getter();
}

// ── Connect ────────────────────────────────────────────────

async function connect(): Promise<{ context: BrowserContext; disconnect: () => void }> {
	const { chromium } = await import("playwright");
	const browser = await chromium.connectOverCDP(`http://127.0.0.1:${CDP_PORT}`);
	const contexts = browser.contexts();
	if (contexts.length === 0) throw new Error("No browser context found");
	return {
		context: contexts[0],
		disconnect: () => browser.close().catch(() => {}),
	};
}

// ── OpenCode ───────────────────────────────────────────────
// Page shows French text with durations:
//   Utilisation glissante    0%   Réinitialisation dans 5 heures 0 minutes
//   Utilisation hebdomadaire 0%   Réinitialisation dans 2 jours 14 heures
//   Utilisation mensuelle   40%   Réinitialisation dans 13 jours 23 heures

async function scrapeOpenCode(context: BrowserContext): Promise<QuotaData> {
	const page = await context.newPage();
	try {
		await page.goto(
			"https://opencode.ai/workspace/wrk_01KNNXTFDBTWXMGQQ5QVFPWTH3/go",
			{ waitUntil: "networkidle" },
		);

		const text = await page.evaluate(() => document.body.innerText);
		const now = Date.now();
		const result: QuotaData = { service: "OpenCode" };

		// Split into sections starting with "Utilisation "
		const parts = text.split(/(?=Utilisation\s)/i);

		for (const part of parts) {
			const pctMatch = part.match(/(\d+)\s*%/);
			const durMatch = part.match(/[Rr]éinitialisation\s+dans\s+(.+)/i);
			const pct = pctMatch ? parseInt(pctMatch[1], 10) : undefined;
			const durMs = durMatch?.[1] ? parseFrenchDuration(durMatch[1].trim()) : null;

			if (/glissante/i.test(part)) {
				result.quick = pct;
				if (durMs !== null) result.quickReset = makeResetInfo(now + durMs);
			} else if (/hebdomadaire/i.test(part)) {
				result.weekly = pct;
				if (durMs !== null) result.weeklyReset = makeResetInfo(now + durMs);
			} else if (/mensuelle/i.test(part)) {
				result.monthly = pct;
				if (durMs !== null) result.monthlyReset = makeResetInfo(now + durMs);
			}
		}

		return result;
	} finally {
		await page.close();
	}
}

// ── Codex ──────────────────────────────────────────────────
// API: GET /backend-api/wham/usage → JSON with rate_limit
//   primary_window   (5h rolling)  → quick
//   secondary_window (weekly)      → weekly

interface CodexWindow {
	used_percent: number;
	limit_window_seconds: number;
	reset_after_seconds: number;
	reset_at: number; // Unix seconds
}

interface CodexUsageResponse {
	rate_limit?: {
		primary_window?: CodexWindow;
		secondary_window?: CodexWindow;
	};
}

async function scrapeCodex(context: BrowserContext): Promise<QuotaData> {
	const page = await context.newPage();
	try {
		// Intercept the usage API response during page load
		let captured: CodexUsageResponse | undefined;
		page.on("response", async (r) => {
			const url = r.url();
			if (
				url.includes("/backend-api/wham/usage") &&
				!url.includes("daily") &&
				!url.includes("credit") &&
				!url.includes("token-usage")
			) {
				try {
					captured = await r.json();
				} catch {
					/* ignore parse errors */
				}
			}
		});

		await page.goto(
			"https://chatgpt.com/codex/cloud/settings/analytics",
			{ waitUntil: "networkidle" },
		);

		// Wait for the API response to be captured
		const apiData = await waitForValue(() => captured, 6000);

		const result: QuotaData = { service: "Codex" };

		if (apiData?.rate_limit) {
			const primary = apiData.rate_limit.primary_window;
			const secondary = apiData.rate_limit.secondary_window;

			if (primary) {
				result.quick = primary.used_percent;
				result.quickReset = makeResetInfo(primary.reset_at * 1000);
			}
			if (secondary) {
				result.weekly = secondary.used_percent;
				result.weeklyReset = makeResetInfo(secondary.reset_at * 1000);
			}
		}

		return result;
	} finally {
		await page.close();
	}
}

// ── Z.ai ───────────────────────────────────────────────────
// API: GET https://api.z.ai/api/monitor/usage/quota/limit
// Requires clicking "Usage" tab to trigger the API call.
// Mapping:
//   TIME_LIMIT                → monthly (web search quota)
//   TOKENS_LIMIT, number >= 5 → quick   (5 Hours Quota)
//   TOKENS_LIMIT, number < 5  → weekly  (Weekly Quota)

interface ZaiQuotaLimit {
	type: string;
	unit: number;
	number: number;
	percentage: number;
	nextResetTime: number; // Unix ms
}

interface ZaiQuotaResponse {
	data?: {
		limits: ZaiQuotaLimit[];
	};
}

async function scrapeZai(context: BrowserContext): Promise<QuotaData> {
	const page = await context.newPage();
	try {
		// Intercept the quota API response
		let captured: ZaiQuotaResponse | undefined;
		page.on("response", async (r) => {
			if (r.url().includes("/api/monitor/usage/quota/limit")) {
				try {
					captured = await r.json();
				} catch {
					/* ignore parse errors */
				}
			}
		});

		await page.goto("https://z.ai/manage-apikey/subscription", {
			waitUntil: "networkidle",
		});

		// Click the Usage tab to trigger the API call
		const usageTab = page.locator('.ant-tabs-tab:has-text("Usage")').first();
		await usageTab.waitFor({ state: "visible", timeout: 10000 });
		await usageTab.click();

		// Wait for the API response to be captured
		const apiData = await waitForValue(() => captured, 6000);

		const result: QuotaData = { service: "Z.ai" };

		if (apiData?.data?.limits) {
			for (const limit of apiData.data.limits) {
				if (limit.type === "TIME_LIMIT") {
					// Monthly web search quota
					result.monthly = limit.percentage;
					result.monthlyReset = makeResetInfo(limit.nextResetTime);
				} else if (limit.type === "TOKENS_LIMIT") {
					if (limit.number >= 5) {
						// 5 Hours Quota
						result.quick = limit.percentage;
						result.quickReset = makeResetInfo(limit.nextResetTime);
					} else {
						// Weekly Quota
						result.weekly = limit.percentage;
						result.weeklyReset = makeResetInfo(limit.nextResetTime);
					}
				}
			}
		}

		return result;
	} finally {
		await page.close();
	}
}

// ── Public API ─────────────────────────────────────────────

export async function scrapeAll(): Promise<QuotaData[]> {
	const { context, disconnect } = await connect();
	try {
		const [opencode, codex, zai] = await Promise.all([
			scrapeOpenCode(context),
			scrapeCodex(context),
			scrapeZai(context),
		]);
		return [opencode, codex, zai];
	} finally {
		disconnect();
	}
}

export async function openAllTabs(): Promise<string[]> {
	const { context, disconnect } = await connect();
	const results: string[] = [];

	try {
		// OpenCode
		const p1 = await context.newPage();
		await p1.goto(
			"https://opencode.ai/workspace/wrk_01KNNXTFDBTWXMGQQ5QVFPWTH3/go",
			{ waitUntil: "domcontentloaded" },
		);
		results.push("✅ OpenCode — opened");

		// Codex
		const p2 = await context.newPage();
		await p2.goto(
			"https://chatgpt.com/codex/cloud/settings/analytics",
			{ waitUntil: "domcontentloaded" },
		);
		results.push("✅ Codex — opened");

		// Z.ai + click Usage tab
		const p3 = await context.newPage();
		await p3.goto("https://z.ai/manage-apikey/subscription", {
			waitUntil: "networkidle",
		});
		const usageTab = p3.locator('.ant-tabs-tab:has-text("Usage")').first();
		await usageTab.waitFor({ state: "visible", timeout: 10000 });
		await usageTab.click();
		results.push("✅ Z.ai — opened & clicked Usage tab");
	} catch (err) {
		const msg = err instanceof Error ? err.message : String(err);
		results.push(`❌ Error: ${msg}`);
	}

	disconnect();
	return results;
}
