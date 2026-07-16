export interface ServiceConfig {
	name: string;
	url: string;
	action: "open" | "scrape-opencode" | "scrape-codex" | "scrape-zai";
}

export const SERVICES: ServiceConfig[] = [
	{
		name: "OpenCode",
		url: "https://opencode.ai/workspace/wrk_01KNNXTFDBTWXMGQQ5QVFPWTH3/go",
		action: "scrape-opencode",
	},
	{
		name: "Codex",
		url: "https://chatgpt.com/codex/cloud/settings/analytics",
		action: "scrape-codex",
	},
	{
		name: "Z.ai",
		url: "https://z.ai/manage-apikey/subscription",
		action: "scrape-zai",
	},
];

export const CDP_PORT = 9222;
