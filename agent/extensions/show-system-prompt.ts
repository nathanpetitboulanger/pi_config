/**
 * System Prompt Viewer
 *
 * Displays the full system prompt that Pi sends to the LLM.
 *
 * Usage:
 *   /system-prompt          — Show system prompt in editor
 *   /system-prompt file     — Save to a file and show path
 */
import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import { writeFileSync, mkdirSync } from "fs";
import { dirname } from "path";

export default function (pi: ExtensionAPI) {
	pi.registerCommand("system-prompt", {
		description: "View the full system prompt sent to the LLM",
		handler: async (args, ctx) => {
			const prompt = ctx.getSystemPrompt();
			const arg = args.trim();

			if (arg === "file" || arg === "save") {
				// Save to a temp file
				const ts = Date.now();
				const filePath = `/tmp/pi-system-prompt-${ts}.md`;
				mkdirSync(dirname(filePath), { recursive: true });
				writeFileSync(filePath, prompt, "utf-8");
				ctx.ui.notify(`System prompt saved to:\n${filePath}\n(${prompt.length} chars)`, "info");
				return;
			}

			// Default: load into editor
			const header = `<!-- System Prompt (${prompt.length} chars) -->\n<!-- Edit mode — changes won't affect the running session -->\n\n`;
			ctx.ui.setEditorText(header + prompt);
			ctx.ui.notify("System prompt loaded in editor. Scroll to review.", "info");
		},
	});
}
