/**
 * スマホ相当の条件で動きの滑らかさを測る。 npm run perf [-- 比べたいビルドのフォルダ ...]
 * WEAK_GPU=1 を付けると描画チップを使わず、塗る量の多さがコマの長さに表れる。
 * Chrome を画面なしで動かし、処理速度を1/4、画素を3倍にして、指の操作を再現する。
 */
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { preview } from "vite";

const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const SLOWDOWN = 4;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** PROFILE=1 のとき、時間を使っている処理を多い順に出す(呼び出し先も含めた時間) */
function printProfile(name: string, { nodes, samples, timeDeltas }: any) {
  const byId = new Map<number, any>(nodes.map((n: any) => [n.id, n]));
  for (const n of nodes) for (const c of n.children ?? []) byId.get(c).parent = n;
  const total = new Map<string, number>();
  samples.forEach((id: number, i: number) => {
    const seen = new Set<string>();
    for (let n = byId.get(id); n; n = n.parent) seen.add(n.callFrame.functionName || `(無名 ${n.callFrame.lineNumber + 1}行)`);
    for (const f of seen) total.set(f, (total.get(f) ?? 0) + timeDeltas[i] / 1000);
  });
  const top = [...total].filter(([f]) => !/^\((root|idle|program)\)$/.test(f)).sort((a, b) => b[1] - a[1]).slice(0, 26);
  console.log(`[${name}] ${top.map(([f, ms]) => `${f} ${Math.round(ms)}`).join(" / ")}`);
}

async function measure(outDir: string) {
  const server = await preview({ root: resolve("."), base: "/", build: { outDir }, preview: { port: 0, open: false }, logLevel: "error" });
  const { port } = server.httpServer.address() as { port: number };
  const profile = mkdtempSync(join(tmpdir(), "world-map-perf-"));
  const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", ...(process.env.WEAK_GPU ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : ["--use-angle=metal"]), "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  try {
    const devtools = await new Promise<string>((ok, fail) => {
      let log = "";
      chrome.on("error", fail);
      chrome.on("exit", () => fail(new Error(log)));
      chrome.stderr.on("data", (d) => { log += d; const m = log.match(/ws:\/\/[^/]+/); if (m) ok(m[0].replace("ws", "http")); });
    });
    const targets = (await (await fetch(`${devtools}/json`)).json()) as { type: string; webSocketDebuggerUrl: string }[];
    const ws = new WebSocket(targets.find((t) => t.type === "page")!.webSocketDebuggerUrl);
    await new Promise((r) => ws.addEventListener("open", r));
    let id = 0;
    const waiting = new Map<number, { ok: (v: any) => void; fail: (e: Error) => void }>();
    ws.addEventListener("message", ({ data }) => {
      const m = JSON.parse(String(data));
      const w = waiting.get(m.id);
      if (!w) return;
      waiting.delete(m.id);
      if (m.error) w.fail(new Error(m.error.message)); else w.ok(m.result);
    });
    const send = (method: string, params = {}) => new Promise<any>((ok, fail) => { waiting.set(++id, { ok, fail }); ws.send(JSON.stringify({ id, method, params })); });
    const run = async (expression: string) => (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }).then((r) => {
      if (r.exceptionDetails) throw new Error(`${expression}: ${r.exceptionDetails.exception?.description}`);
      return r;
    })).result.value;

    await send("Performance.enable");
    await send("Profiler.enable");
    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
    await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    await send("Emulation.setCPUThrottlingRate", { rate: SLOWDOWN });
    await send("Page.addScriptToEvaluateOnNewDocument", { source: `
      window.perfFrames = []; window.perfLong = 0; window.perfTriangles = 0; window.perfDraws = 0; window.perfPrograms = 0; window.perfCompile = 0; window.perfRenders = 0;
      const gl = WebGL2RenderingContext.prototype;
      const { drawElements, linkProgram, getProgramParameter, clear } = gl;
      gl.drawElements = function (mode, count, ...rest) { perfTriangles += count / 3; perfDraws++; return drawElements.call(this, mode, count, ...rest); };
      gl.linkProgram = function (p) { perfPrograms++; return linkProgram.call(this, p); };
      gl.getProgramParameter = function (...a) { const t = performance.now(); const r = getProgramParameter.apply(this, a); perfCompile += performance.now() - t; return r; };
      gl.clear = function (mask) { if (mask & this.COLOR_BUFFER_BIT) perfRenders++; return clear.call(this, mask); };
      let last = 0; requestAnimationFrame(function f(t) { if (last) perfFrames.push(t - last); last = t; requestAnimationFrame(f); });
      new PerformanceObserver((l) => { for (const e of l.getEntries()) { perfLong += e.duration; window.lastLong = e.startTime + e.duration; } }).observe({ type: "longtask" });` });
    const busy = async () => Object.fromEntries((await send("Performance.getMetrics")).metrics.map((m: any) => [m.name, m.value])).TaskDuration * 1000;

    const results: Record<string, string> = {};
    const record = async (name: string, action: () => Promise<unknown>, settle: number) => {
      await run("perfFrames.length = 0; perfLong = perfTriangles = perfDraws = perfPrograms = perfCompile = perfRenders = 0");
      const before = await busy();
      if (process.env.PROFILE) await send("Profiler.start");
      await action();
      await sleep(settle);
      if (process.env.PROFILE) printProfile(name, (await send("Profiler.stop")).profile);
      const used = (await busy()) - before;
      const f = JSON.parse(await run("JSON.stringify({ frames: perfFrames, long: perfLong, triangles: perfTriangles / perfRenders, draws: perfDraws / perfRenders, programs: perfPrograms, compile: perfCompile })"));
      const over = f.frames.filter((x: number) => x > 34).length;
      results[name] = `処理 ${Math.round(used)}ms / 引っかかり(50ms超)の合計 ${Math.round(f.long)}ms / 平均のコマ ${(f.frames.reduce((a: number, b: number) => a + b, 0) / f.frames.length).toFixed(1)}ms / 最長 ${Math.round(Math.max(...f.frames))}ms / 34ms超 ${over}回 / 1コマの三角形 ${Math.round(f.triangles / 1000)}千・描画命令 ${Math.round(f.draws)} / 描画プログラムの準備 ${f.programs}個 ${Math.round(f.compile)}ms`;
    };

    await send("Page.enable");
    await send("Page.navigate", { url: `http://localhost:${port}/` });
    await sleep(5000);
    results["読み込み"] = `引っかかりの合計 ${await run("Math.round(perfLong)")}ms / 落ち着くまで ${await run("Math.round(window.lastLong ?? 0)")}ms / 描く画素 ${await run("(()=>{const c=document.querySelector('canvas');return c.width+'x'+c.height})()")}`;
    const swipe = (dx: number, dy: number) => send("Input.synthesizeScrollGesture", { x: 195, y: 420, xDistance: dx, yDistance: dy, speed: 600, gestureSourceType: "touch", preventFling: false });
    const pinch = (scaleFactor: number) => send("Input.synthesizePinchGesture", { x: 195, y: 300, scaleFactor, relativeSpeed: 500, gestureSourceType: "touch" });
    const tap = (x: number, y: number) => send("Input.synthesizeTapGesture", { x, y, gestureSourceType: "touch" });
    await record("全体を回す", async () => { await swipe(-150, 0); await swipe(150, 40); }, 800);
    for (const [name, x, y] of [["国をタップ", 150, 380], ["続けて別の国をタップ", 195, 340], ["もう1か国", 130, 330]] as const) {
      await record(name, () => tap(x, y), 1800);
      results[name] += ` (${await run("document.querySelector('#card h1')?.innerText ?? 'なし'")})`;
    }
    // 直前に中国などを真ん中に寄せてあるので、区画や都市の多い陸地の上で拡大することになる
    await record("拡大する", async () => { await pinch(3); await pinch(3); }, 1200);
    await record("拡大して回す", async () => { await swipe(-150, 60); await swipe(150, -120); }, 1000);
    await record("さらに拡大する", () => pinch(2.2), 1200);
    await record("さらに拡大して回す", async () => { await swipe(-150, 60); await swipe(150, -120); }, 1000);
    await record("縮小する", async () => { await pinch(0.35); await pinch(0.35); }, 1000);
    const shot = await send("Page.captureScreenshot", { format: "jpeg", quality: 70 });
    ws.close();
    return { results, shot: shot.data as string };
  } finally {
    chrome.removeAllListeners("exit");
    const closed = new Promise((r) => chrome.on("exit", r));
    chrome.kill();
    await closed;
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    await server.close();
  }
}

// 互いに邪魔をしないよう、1つずつ測る
for (const dir of [...process.argv.slice(2), "dist"]) {
  const { results, shot } = await measure(resolve(dir));
  console.log(`\n${dir}`);
  for (const [name, text] of Object.entries(results)) console.log(`  ${name}: ${text}`);
  if (process.env.SHOT) (await import("node:fs")).writeFileSync(`${process.env.SHOT}-${dir.split("/").pop()}.jpg`, Buffer.from(shot, "base64"));
}
