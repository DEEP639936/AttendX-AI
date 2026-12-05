// ═══════════════════════════════════════════════════════════════
// AttendX AI — Next.js instrumentation hook
//
// The Next.js server process is the supervised process, so the Python
// backend (FastAPI on :8000) is spawned as ITS child — this keeps the
// backend alive for as long as the web app runs.
//
// Idempotent: if the backend already answers on :8000, nothing spawns.
// Set ATTENDX_PY_BACKEND=false to disable the auto-spawn entirely.
// ═══════════════════════════════════════════════════════════════

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.ATTENDX_PY_BACKEND === "false") return;

  if (await probe("http://127.0.0.1:8000/api/v1/system/health")) {
    console.log("[AttendX AI] Python backend already healthy on :8000 — not spawning.");
    return;
  }

  try {
    // Bypass webpack's static analysis — child_process / fs are Node
    // builtins and this code only ever executes inside the Node.js
    // server runtime (guarded above).
    const nodeRequire = eval("require") as (id: string) => any;
    const { spawn } = nodeRequire("child_process") as typeof import("child_process");
    const { existsSync } = nodeRequire("fs") as typeof import("fs");

    // Resolve the Python interpreter: explicit env → backend/.venv → PATH.
    const backendDir = process.env.ATTENDX_BACKEND_DIR || "backend";
    const candidates = [
      process.env.ATTENDX_PYTHON,
      `${backendDir}/.venv/bin/python3`,
      "/home/z/.venv/bin/python3",
      "python3",
    ].filter(Boolean) as string[];
    const python = candidates.find((p) => p === "python3" || existsSync(p)) || "python3";

    // Inherit env but drop a foreign DATABASE_URL (e.g. a Prisma-format
    // value) so the backend reads its own backend/.env instead.
    const env: Record<string, string> = { ...process.env } as Record<string, string>;
    delete env.DATABASE_URL;
    if (process.env.ATTENDX_PY_DATABASE_URL) env.DATABASE_URL = process.env.ATTENDX_PY_DATABASE_URL;

    const spawnFn = spawn as (...args: unknown[]) => import("child_process").ChildProcess;
    const child = spawnFn(
      python,
      ["-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--log-level", "warning"],
      {
        cwd: backendDir,
        env,
        detached: true,
        stdio: ["ignore", "pipe", "pipe"],
      }
    ) as import("child_process").ChildProcessByStdio<null, import("stream").Readable, import("stream").Readable>;

    child.stdout?.on("data", (d) => process.stdout.write(`[py-backend] ${d}`));
    child.stderr?.on("data", (d) => process.stderr.write(`[py-backend] ${d}`));
    child.on("error", (err) => console.error("[AttendX AI] Failed to spawn Python backend:", err));
    child.on("exit", (code) => console.warn(`[AttendX AI] Python backend exited (code ${code})`));
    child.unref();

    console.log("[AttendX AI] Python backend spawned (pid", child.pid, `) via ${python} → http://127.0.0.1:8000`);
  } catch (err) {
    console.error("[AttendX AI] Python backend spawn error:", err);
  }
}

async function probe(url: string): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}
