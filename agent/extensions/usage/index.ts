import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import { scrapeAll, openAllTabs } from "./scraper.js";
import { renderDashboard } from "./renderer.js";

export default function usageExtension(pi: ExtensionAPI) {
	pi.registerCommand("usage", {
		description: "Show AI subscription usage (OpenCode, Codex, Z.ai)",
		handler: async (_args, ctx) => {
			ctx.ui.notify("Scraping usage data...", "info");

			try {
				const data = await scrapeAll();
				const dashboard = renderDashboard(data);
				ctx.ui.notify(dashboard, "success");
			} catch (err) {
				const msg = err instanceof Error ? err.message : String(err);
				if (msg.includes("connectOverCDP") || msg.includes("ECONNREFUSED")) {
					ctx.ui.notify(
						"Cannot connect to Brave on port 9222. Launch with: brave --remote-debugging-port=9222",
						"error",
					);
				} else {
					ctx.ui.notify(`Error: ${msg}`, "error");
				}
			}
		},
	});

	pi.registerCommand("usage browser", {
		description: "Open AI subscription usage pages in browser tabs",
		handler: async (_args, ctx) => {
			ctx.ui.notify("Opening usage pages...", "info");

			try {
				const results = await openAllTabs();
				ctx.ui.notify(
					results.join("\n"),
					results.every((r) => r.startsWith("✅")) ? "success" : "info",
				);
			} catch (err) {
				const msg = err instanceof Error ? err.message : String(err);
				ctx.ui.notify(`Error: ${msg}`, "error");
			}
		},
	});
}
