import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import { Type } from "@sinclair/typebox";
import { spawn, type ChildProcess } from "node:child_process";
import { unlinkSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";

let recordingProc: ChildProcess | null = null;
let tempFile = "";
let recordStart = 0;

function getApiKey(): string {
  if (process.env.GROQ_API_KEY) return process.env.GROQ_API_KEY;
  try {
    const zshrc = readFileSync("/home/nathan/.zshrc", "utf-8");
    const match = zshrc.match(/export GROQ_API_KEY="([^"]+)"/);
    return match?.[1] || "";
  } catch { return ""; }
}

function transcribe(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const key = getApiKey();
    if (!key) { reject(new Error("GROQ_API_KEY not set")); return; }
    const child = spawn("curl", [
      "-s", "-X", "POST",
      "https://api.groq.com/openai/v1/audio/transcriptions",
      "-H", `Authorization: Bearer ${key}`,
      "-F", `file=@${file}`,
      "-F", "model=whisper-large-v3-turbo",
      "-F", "response_format=text",
    ], { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    child.stdout.on("data", (d: Buffer) => { stdout += d.toString(); });
    child.stderr.on("data", () => {});
    child.on("close", (code) => {
      if (code !== 0) reject(new Error(`curl exited with code ${code}`));
      else resolve(stdout.trim());
    });
    child.on("error", reject);
    setTimeout(() => { child.kill(); reject(new Error("Transcription timeout")); }, 30_000);
  });
}

function startRecording(): void {
  tempFile = resolve(tmpdir(), `whisper_${randomUUID()}.wav`);
  recordStart = Date.now();
  recordingProc = spawn("arecord", ["-f", "S16_LE", "-r", "16000", "-c", "1", tempFile], {
    stdio: ["ignore", "ignore", "ignore"],
  });
}

async function stopRecording(): Promise<{ text: string; duration: string } | null> {
  const proc = recordingProc;
  recordingProc = null;
  if (!proc || !proc.pid) return null;

  // Kill arecord
  proc.kill("SIGTERM");

  // Wait for it to exit (max 2s)
  await new Promise<void>((res) => {
    const timeout = setTimeout(() => {
      try { proc.kill("SIGKILL"); } catch {}
      res();
    }, 2000);
    proc.on("exit", () => { clearTimeout(timeout); res(); });
  });

  const duration = ((Date.now() - recordStart) / 1000).toFixed(1);

  if (!existsSync(tempFile)) return { text: "", duration };

  try {
    const text = await transcribe(tempFile);
    return { text, duration };
  } catch {
    return { text: "", duration };
  } finally {
    try { unlinkSync(tempFile); } catch {}
  }
}

function isRecording(): boolean {
  return recordingProc !== null && recordingProc.pid !== undefined;
}

export default function (pi: ExtensionAPI) {

  pi.registerTool({
    name: "voice_record",
    label: "🎙️ Voice Record",
    description:
      "Record audio from microphone and transcribe it. Call with action='start' to begin, action='stop' to end and transcribe.",
    parameters: Type.Object({
      action: Type.String({ description: "start or stop" }),
    }),
    async execute(_toolCallId, params, _signal, onUpdate) {
      if (params.action === "start" || !isRecording()) {
        startRecording();
        return {
          content: [{ type: "text", text: "🎙️ Enregistrement démarré. Dis-moi de stopper." }],
          details: { action: "started" },
        };
      } else {
        onUpdate?.({ content: [{ type: "text", text: "⏳ Transcription..." }] });
        const result = await stopRecording();
        if (!result) {
          return { content: [{ type: "text", text: "❌ Fichier introuvable." }], isError: true, details: {} };
        }
        if (!result.text) {
          return { content: [{ type: "text", text: "⚠️ Aucun texte détecté." }], details: { duration: `${result.duration}s` } };
        }
        return { content: [{ type: "text", text: result.text }], details: { duration: `${result.duration}s` } };
      }
    },
  });

  pi.on("input", async (event) => {
    if (isRecording()) {
      const text = event.text.toLowerCase().trim();
      if (text === "/stop" || text === "stop" || text === "/v" || text === "/voice stop") {
        const result = await stopRecording();
        if (result) {
          pi.sendUserMessage(`[Voice ${result.duration}s] ${result.text}`, { deliverAs: "followUp" });
        }
        return { action: "handled" };
      }
    }
  });

  pi.registerShortcut("ctrl+w", {
    description: "Démarrer/arrêter l'enregistrement vocal",
    handler: async (ctx) => {
      try {
        if (!isRecording()) {
          startRecording();
          ctx.ui.setStatus("voice", "🎙️ Enregistrement... (ctrl+w ou /stop pour arrêter)");
          ctx.ui.notify("🎙️ Enregistrement en cours...", "info");
        } else {
          ctx.ui.setStatus("voice", "⏳ Transcription...");
          const result = await stopRecording();
          if (result && result.text) {
            pi.sendUserMessage(`[Voice ${result.duration}s] ${result.text}`, { deliverAs: "followUp" });
          } else if (result) {
            ctx.ui.notify("⚠️ Aucun texte détecté", "info");
          } else {
            ctx.ui.notify("❌ Erreur d'enregistrement", "error");
          }
          ctx.ui.setStatus("voice", "");
        }
      } catch (e: any) {
        ctx.ui.notify(`❌ ${e.message}`, "error");
        ctx.ui.setStatus("voice", "");
      }
    },
  });

  pi.registerCommand("v", {
    description: "Enregistrer et transcrire sa voix",
    handler: async (_args, ctx) => {
      try {
        if (!isRecording()) {
          startRecording();
          ctx.ui.setStatus("voice", "🎙️ Enregistrement... (ctrl+w ou /stop pour arrêter)");
          ctx.ui.notify("🎙️ Enregistrement en cours...", "info");
        } else {
          ctx.ui.setStatus("voice", "⏳ Transcription...");
          const result = await stopRecording();
          if (result && result.text) {
            pi.sendUserMessage(`[Voice ${result.duration}s] ${result.text}`, { deliverAs: "followUp" });
          } else if (result) {
            ctx.ui.notify("⚠️ Aucun texte détecté", "info");
          } else {
            ctx.ui.notify("❌ Erreur d'enregistrement", "error");
          }
          ctx.ui.setStatus("voice", "");
        }
      } catch (e: any) {
        ctx.ui.notify(`❌ ${e.message}`, "error");
        ctx.ui.setStatus("voice", "");
      }
    },
  });

  // Cleanup on shutdown
  pi.on("session_shutdown", async () => {
    if (isRecording()) {
      recordingProc?.kill("SIGTERM");
      recordingProc = null;
    }
  });
}
