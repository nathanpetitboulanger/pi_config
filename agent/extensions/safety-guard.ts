import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import { isToolCallEventType } from "@mariozechner/pi-coding-agent";

/**
 * Safety Guard — protects against destructive shell commands.
 *
 * - BLOCKED (no confirmation): catastrophic commands that can destroy data
 *   irrevocably (rm -rf /, mkfs, dd to disk, etc.)
 * - CONFIRM: risky commands that need user approval before running
 *   (recursive rm, sudo, chmod 777, etc.)
 * - PASS: everything else runs normally
 */

// ── Helpers ──────────────────────────────────────────────────────────

/** Normalize a command for matching: collapse whitespace, strip comments */
function normalize(cmd: string): string {
  return cmd
    .split("\n")
    .map((line) => line.replace(/#.*$/, "").trim())
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Check if any pattern matches the normalized command */
function matches(cmd: string, patterns: RegExp[]): boolean {
  const n = normalize(cmd);
  return patterns.some((p) => p.test(n));
}

// ── Rule definitions ─────────────────────────────────────────────────

/**
 * Patterns for commands that are ALWAYS blocked.
 * These can cause irreversible data loss or system damage.
 *
 * For rm -rf, we only block when targeting / or ~ exactly (not subpaths).
 * rm -rf on subpaths like /tmp/foo goes to CONFIRM instead.
 */
const BLOCKED_PATTERNS: RegExp[] = [
  /** rm -rf / or rm -rf ~ exactly (not subpaths!) */
  /\brm\s+(-[a-qs-z]*r[a-qs-z]*f[a-qs-z]*\s+|-[a-qs-z]*f[a-qs-z]*r[a-qs-z]*\s+)\/\s*$/,
  /\brm\s+(-[a-qs-z]*r[a-qs-z]*f[a-qs-z]*\s+|-[a-qs-z]*f[a-qs-z]*r[a-qs-z]*\s+)~\s*$/,
  /\brm\s+(-[a-qs-z]*r[a-qs-z]*f[a-qs-z]*\s+|-[a-qs-z]*f[a-qs-z]*r[a-qs-z]*\s+)\$home\s*$/,
  /\brm\s+(-[a-qs-z]*r[a-qs-z]*f[a-qs-z]*\s+|-[a-qs-z]*f[a-qs-z]*r[a-qs-z]*\s+)\*\s*$/,
  /\brm\s+(-[a-qs-z]*r[a-qs-z]*f[a-qs-z]*\s+|-[a-qs-z]*f[a-qs-z]*r[a-qs-z]*\s+)\*\/\*\s*$/,
  /\brm\s+(-[a-qs-z]*r[a-qs-z]*f[a-qs-z]*\s+|-[a-qs-z]*f[a-qs-z]*r[a-qs-z]*\s+)\.\.\/\.\.\s*$/,
  /\brm\s+--recursive\s+--force\s+\/\s*$/,
  /\brm\s+--recursive\s+--force\s+~\s*$/,

  /** sudo rm -rf / or ~ exactly */
  /\bsudo\s+.*\brm\s+.*-[a-z]*r[a-z]*f[a-z]*\s+\/\s*$/,
  /\bsudo\s+.*\brm\s+.*-[a-z]*r[a-z]*f[a-z]*\s+~\s*$/,

  /** Format / wipe filesystem */
  /\bmkfs\b/,
  /\bdd\s+.*of=\/dev\//,
  /\bshred\s+.*\/dev\//,

  /** Fork bomb */
  /:\(\)\{\s*:\|:\s*&\s*\}\s*;/,
  /\b(fork bomb)\b/,

  /** Overwrite / destroy critical system files */
  />\s*\/dev\/sda/,
  /\bmv\s+.*\/dev\/null\b/,

  /** chmod / chown root/home recursively */
  /\bchmod\s+(-[a-z]*r[a-z]*\s+)?(000|777)\s+(-[a-z]*r[a-z]*\s+)?(\/\s*$|~\s*$)/,
  /\bchown\s+.*(-[a-z]*r[a-z]*\s+)?(\/\s*$|~\s*$)/,

  /** Shutdown / reboot (often unintended in agent context) */
  /\b(shutdown\s+(-h|-r|--halt|--reboot)|reboot\b)/,

  /** Block device write */
  /\bblockdev\s+--flushbufs\b/,
];

/**
 * Patterns for commands that require user confirmation.
 * These are risky but sometimes legitimate.
 */
const CONFIRM_PATTERNS: { pattern: RegExp; reason: string }[] = [
  {
    pattern: /\bsudo\b/,
    reason: "Commande sudo détectée",
  },
  {
    pattern: /\brm\s+.*(-[a-qs-z]*r[a-qs-z]*f[a-qs-z]*|-[a-qs-z]*f[a-qs-z]*r[a-qs-z]*|--recursive\s+--force)/,
    reason: "Suppression récursive et forcée (rm -rf)",
  },
  {
    pattern: /\brm\s+(-r|-rf|-fr|--recursive)\s/,
    reason: "Suppression récursive (rm -r/rf)",
  },
  {
    pattern: /\bgit\s+(push\s+.*--force|push\s+.*-f\b|reset\s+--hard|clean\s+-fd)/,
    reason: "Opération git destructive",
  },
  {
    pattern: /\bchmod\s+(000|777|a\+[rwx])\s/,
    reason: "Changement de permissions extrême",
  },
  {
    pattern: /\b(npm\s+publish|pip\s+upload|docker\s+push)\b/,
    reason: "Publication / push vers un registry distant",
  },
  {
    pattern: /\bkubectl\s+(delete|apply)\s/,
    reason: "Commande kubectl qui modifie le cluster",
  },
  {
    pattern: /\bterraform\s+(destroy|apply)\b/,
    reason: "Commande Terraform destructive",
  },
  {
    pattern: /\bdocker\s+(system\s+prune|volume\s+prune|rmi\s+.*-\w*a)/,
    reason: "Nettoyage Docker qui supprime des données",
  },
  {
    pattern: /\bsystemctl\s+(restart|stop|disable)\b/,
    reason: "Modification d'un service système",
  },
  {
    pattern: /\bkill\s+-9\s+(1|$$|\$\{?\{?pid)/,
    reason: "Kill -9 sur un processus critique",
  },
];

// ── Extension ────────────────────────────────────────────────────────

export default function (pi: ExtensionAPI) {
  pi.on("session_start", async (_event, ctx) => {
    // ctx.ui.notify("🛡️ Safety Guard actif", "info");
  });

  pi.on("tool_call", async (event, ctx) => {
    if (!isToolCallEventType("bash", event)) return;

    const command = event.input.command;
    if (!command) return;

    // ── Hard block ──────────────────────────────────────────────────
    if (matches(command, BLOCKED_PATTERNS)) {
      return {
        block: true,
        reason:
          "🚫 COMMANDE BLOQUÉE — Cette commande est considérée comme cataclysmique " +
          "et a été bloquée automatiquement par Safety Guard.\n" +
          "Si vous êtes absolument sûr de ce que vous faites, " +
          "exécutez-la directement dans votre terminal.",
      };
    }

    // ── Confirmation required ───────────────────────────────────────
    for (const { pattern, reason } of CONFIRM_PATTERNS) {
      if (pattern.test(normalize(command))) {
        const short = command.length > 120 ? command.slice(0, 120) + "…" : command;
        const ok = await ctx.ui.confirm(
          `⚠️ ${reason}`,
          `Autoriser cette commande ?\n\n${short}`,
        );
        if (!ok) {
          return {
            block: true,
            reason: `Bloquée par l'utilisateur — ${reason}`,
          };
        }
        return; // user approved → let it through
      }
    }
  });
}
