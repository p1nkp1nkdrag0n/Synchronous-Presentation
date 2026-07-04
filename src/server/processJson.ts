import { spawn } from "node:child_process";
import readline from "node:readline";

export interface JsonProcessResult {
  code: number;
  stdout: unknown[];
}

export function runJsonProcess(
  command: string,
  args: string[],
  onJson?: (payload: Record<string, unknown>) => void
): Promise<JsonProcessResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      windowsHide: true,
      env: {
        ...process.env,
        PYTHONIOENCODING: "utf-8"
      },
      stdio: ["ignore", "pipe", "pipe"]
    });
    const parsed: unknown[] = [];
    let stderr = "";

    const rl = readline.createInterface({ input: child.stdout });
    rl.on("line", (line) => {
      const trimmed = line.trim();
      if (!trimmed) {
        return;
      }
      try {
        const payload = JSON.parse(trimmed) as Record<string, unknown>;
        parsed.push(payload);
        onJson?.(payload);
      } catch {
        parsed.push({ event: "text", message: trimmed });
      }
    });

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("error", reject);
    child.on("close", (code) => {
      rl.close();
      if (code && code !== 0) {
        reject(new Error(stderr.trim() || `${command} exited with code ${code}`));
        return;
      }
      resolve({ code: code ?? 0, stdout: parsed });
    });
  });
}
