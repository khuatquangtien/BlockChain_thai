const { spawn } = require("child_process");

const RPC_URL = "http://127.0.0.1:8545";
const isWin = process.platform === "win32";
const npxCmd = isWin ? "npx.cmd" : "npx";

const children = [];

function shutdown() {
  console.log("\n[P2E Platform] Đang dừng toàn bộ hệ thống...");
  for (const child of children) {
    if (child && !child.killed) {
      if (isWin) {
        spawn("taskkill", ["/pid", String(child.pid), "/f", "/t"], { stdio: "ignore" });
      } else {
        child.kill("SIGTERM");
      }
    }
  }
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

async function isRpcReady() {
  try {
    const res = await fetch(RPC_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", method: "eth_blockNumber", params: [], id: 1 }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function waitForRpc(timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await isRpcReady()) return true;
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

function runAndWait(cmd, args, label) {
  return new Promise((resolve, reject) => {
    console.log(`\n[P2E Platform] ${label}...`);
    const proc = spawn(cmd, args, { stdio: "inherit", shell: isWin });
    proc.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${label} thất bại (exit code ${code})`));
    });
  });
}

async function main() {
  console.log("====================================================");
  console.log("  ⚡ ArenaGold Play-to-Earn Platform — Auto Start");
  console.log("====================================================");

  // 1. Start Hardhat Node if not already running
  if (await isRpcReady()) {
    console.log("[P2E Platform] Hardhat Node đã chạy sẵn tại http://127.0.0.1:8545");
  } else {
    console.log("[P2E Platform] Đang khởi động Hardhat Local Blockchain...");
    const nodeProc = spawn(npxCmd, ["hardhat", "node"], {
      stdio: ["ignore", "pipe", "pipe"],
      shell: isWin,
    });
    children.push(nodeProc);

    nodeProc.stderr.on("data", (d) => {
      const msg = d.toString().trim();
      if (msg) console.error("[Hardhat]", msg);
    });

    const ready = await waitForRpc(30000);
    if (!ready) {
      console.error("[P2E Platform] Không thể khởi động Hardhat Node.");
      shutdown();
    }
    console.log("[P2E Platform] ✅ Hardhat Local Blockchain đã sẵn sàng (http://127.0.0.1:8545)");
  }

  // 2. Deploy Smart Contracts to localhost
  await runAndWait(
    npxCmd,
    ["hardhat", "run", "scripts/deploy.js", "--network", "localhost"],
    "Đang deploy Smart Contracts & khởi tạo dữ liệu mẫu"
  );

  // 3. Start Vite Frontend Dev Server
  console.log("\n[P2E Platform] Đang khởi động giao diện Web3.js DApp...");
  console.log("[P2E Platform] 🌐 Truy cập tại: http://localhost:5173");
  console.log("[P2E Platform] (Nhấn Ctrl + C để dừng toàn bộ dự án)\n");

  const viteProc = spawn(npxCmd, ["vite", "--config", "frontend/vite.config.js", "--open"], {
    stdio: "inherit",
    shell: isWin,
  });
  children.push(viteProc);

  viteProc.on("close", () => {
    shutdown();
  });
}

main().catch((err) => {
  console.error("[P2E Platform] Lỗi:", err.message);
  shutdown();
});
