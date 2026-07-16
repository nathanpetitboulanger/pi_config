import type { QuotaData, ResetInfo } from "./scraper.js";

const BAR_WIDTH = 20;

function bar(pct: number): string {
	const filled = Math.round((pct / 100) * BAR_WIDTH);
	const empty = BAR_WIDTH - filled;
	const fill = "█".repeat(filled);
	const gap = "░".repeat(empty);
	return `${fill}${gap}`;
}

// Rose-violet palette
const ROSE = "\x1b[38;5;176m";
const MAGENTA = "\x1b[38;5;163m";
const LAVENDER = "\x1b[38;5;183m";
const PLUM = "\x1b[38;5;96m";
const CYAN = "\x1b[38;5;117m";

function color(pct: number): string {
	if (pct >= 90) return "\x1b[31m";
	if (pct >= 70) return "\x1b[33m";
	return ROSE;
}

const RESET = "\x1b[0m";
const BOLD = "\x1b[1m";
const DIM = "\x1b[2m";
const ITALIC = "\x1b[3m";

function quotaLine(label: string, pct?: number, reset?: ResetInfo): string {
	if (pct === undefined) return "";
	const remaining = 100 - pct;
	const clr = color(pct);

	// Build the reset info: remaining time → renewal date
	let datePart = "";
	if (reset) {
		datePart = ` ${DIM}${ITALIC}↻ ${reset.remainingHuman} ${CYAN}→${RESET}${DIM}${ITALIC} ${reset.renewalDate}${RESET}`;
	}

	return `  ${DIM}${label.padEnd(8)}${RESET} ${clr}${bar(pct)}${RESET} ${BOLD}${String(pct).padStart(3)}%${RESET} used (${remaining}% left)${datePart}`;
}

export function renderDashboard(data: QuotaData[]): string {
	const lines: string[] = [];

	lines.push("");
	lines.push(`${BOLD}${PLUM}╭─ Usage Dashboard ────────────────────────────────────────────╮${RESET}`);
	lines.push("");

	for (const svc of data) {
		lines.push(`  ${BOLD}${LAVENDER}${svc.service}${RESET}`);

		if (svc.quick !== undefined) {
			lines.push(quotaLine("Quick", svc.quick, svc.quickReset));
		}
		if (svc.weekly !== undefined) {
			lines.push(quotaLine("Weekly", svc.weekly, svc.weeklyReset));
		}
		if (svc.monthly !== undefined) {
			lines.push(quotaLine("Monthly", svc.monthly, svc.monthlyReset));
		}

		lines.push("");
	}

	lines.push(`${BOLD}${PLUM}╰────────────────────────────────────────────────────────────╯${RESET}`);
	lines.push("");

	return lines.join("\n");
}
