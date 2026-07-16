import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";

export default function (pi: ExtensionAPI) {
  pi.registerCommand("sub", {
    description: "Run a subagent: /sub <agent> <task>",
    handler: async (args, ctx) => {
      if (!args || args.trim().length === 0) {
        ctx.ui.notify("Usage: /sub <agent> <task>\nExample: /sub scout \"analyze the auth system\"", "error");
        return;
      }

      // Parse: first word = agent name, rest = task
      const trimmed = args.trim();
      const spaceIdx = trimmed.indexOf(" ");

      if (spaceIdx === -1) {
        // Only agent name, no task — ask LLM to figure it out
        const agent = trimmed;
        pi.sendUserMessage(
          `Run the subagent "${agent}" with a task appropriate to the current context.`,
          { deliverAs: "steer" },
        );
        return;
      }

      const agent = trimmed.slice(0, spaceIdx);
      const task = trimmed.slice(spaceIdx + 1);

      pi.sendUserMessage(
        `Run the subagent "${agent}" with this task: ${task}`,
        { deliverAs: "steer" },
      );
    },
  });
}
