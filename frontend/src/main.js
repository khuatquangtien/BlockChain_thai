import Web3 from "web3";
import contractsData from "./contracts.json";
import { CyberCoinGame } from "./game.js";

const HARDHAT_RPC = "http://127.0.0.1:8545";
const HARDHAT_CHAIN_ID_HEX = "0x7a69"; // 31337

const state = {
  web3: null,
  mode: null, // 'metamask' | 'local'
  account: null,
  localAccounts: [],
  ownerAddress: null,
  tokenContract: null,
  nftContract: null,
  managerContract: null,
  playerStats: null,
  config: {
    rewardPerPoint: 0.1,
    dailyRewardCap: 500,
    dailyCheckInReward: 25,
    maxScorePerGame: 1000,
  },
  lastGameScore: 0,
};

// ========================
// Helpers
// ========================

const $ = (id) => document.getElementById(id);

function shortAddr(addr) {
  if (!addr) return "";
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

function fromWei(val) {
  if (!state.web3 || val === undefined || val === null) return "0.00";
  const num = Number(state.web3.utils.fromWei(val.toString(), "ether"));
  return num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fromWeiNum(val) {
  if (!state.web3 || val === undefined || val === null) return 0;
  return Number(state.web3.utils.fromWei(val.toString(), "ether"));
}

function toWei(val) {
  return state.web3.utils.toWei(String(val), "ether");
}

function showToast(message, type = "info") {
  const container = $("toast-container");
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 4500);
}

function addTxLog(action, txHash) {
  const log = $("tx-log");
  if (log.querySelector(".muted")) log.innerHTML = "";
  const item = document.createElement("div");
  item.className = "tx-item";
  const timeStr = new Date().toLocaleTimeString("vi-VN");
  item.innerHTML = `
    <div><strong>${action}</strong> <span class="muted small">(${timeStr})</span></div>
    <div class="tx-hash">Tx: ${shortAddr(txHash)}</div>
  `;
  log.prepend(item);
}

function extractError(err) {
  const raw = err?.cause?.message || err?.data?.message || err?.message || String(err);
  const match = raw.match(/reverted with reason string '([^']+)'/);
  if (match) return match[1];
  if (raw.includes("User denied") || raw.includes("rejected")) return "Người dùng đã hủy giao dịch.";
  return raw.slice(0, 140);
}

// ========================
// Web3 Initialization
// ========================

function initContracts() {
  const { P2EToken, GameItemNFT, RewardManager } = contractsData.contracts;
  state.tokenContract = new state.web3.eth.Contract(P2EToken.abi, P2EToken.address);
  state.nftContract = new state.web3.eth.Contract(GameItemNFT.abi, GameItemNFT.address);
  state.managerContract = new state.web3.eth.Contract(RewardManager.abi, RewardManager.address);
}

async function connectLocalDemo() {
  try {
    state.web3 = new Web3(HARDHAT_RPC);
    const accounts = await state.web3.eth.getAccounts();
    if (!accounts.length) throw new Error("Không tìm thấy tài khoản Hardhat Local.");

    state.mode = "local";
    state.localAccounts = accounts.slice(0, 5);
    state.account = state.localAccounts[0];
    initContracts();

    const select = $("local-account-select");
    select.innerHTML = state.localAccounts
      .map((acc, i) => {
        const label = i === 0 ? `Account #0 (Admin)` : `Account #${i} (Player ${i})`;
        return `<option value="${acc}">${label} — ${shortAddr(acc)}</option>`;
      })
      .join("");
    select.classList.remove("hidden");

    updateConnectionBanner(`Đã kết nối Local Hardhat Node · Ví: <strong>${shortAddr(state.account)}</strong>`, "Hardhat Local (31337)", true);
    showToast("Kết nối chế độ Demo Local (Web3.js -> Hardhat RPC) thành công!", "success");
    await refreshAll();
  } catch (err) {
    showToast("Không kết nối được Hardhat Node (127.0.0.1:8545). Hãy chạy `npm run node` trước!", "error");
    console.error(err);
  }
}

async function connectMetaMask() {
  if (!window.ethereum) {
    showToast("Chưa cài đặt MetaMask! Bạn có thể dùng nút ⚡ Local Demo.", "error");
    return;
  }
  try {
    await window.ethereum.request({ method: "eth_requestAccounts" });
    try {
      await window.ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: HARDHAT_CHAIN_ID_HEX }],
      });
    } catch (switchErr) {
      if (switchErr.code === 4902) {
        await window.ethereum.request({
          method: "wallet_addEthereumChain",
          params: [
            {
              chainId: HARDHAT_CHAIN_ID_HEX,
              chainName: "Hardhat Localhost 8545",
              rpcUrls: [HARDHAT_RPC],
              nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 },
            },
          ],
        });
      }
    }

    state.web3 = new Web3(window.ethereum);
    const accounts = await state.web3.eth.getAccounts();
    state.mode = "metamask";
    state.account = accounts[0];
    $("local-account-select").classList.add("hidden");
    initContracts();

    window.ethereum.on("accountsChanged", async (accs) => {
      if (accs.length) {
        state.account = accs[0];
        updateConnectionBanner(`Đã kết nối MetaMask · Ví: <strong>${shortAddr(state.account)}</strong>`, "MetaMask (31337)", true);
        await refreshAll();
      }
    });

    updateConnectionBanner(`Đã kết nối MetaMask · Ví: <strong>${shortAddr(state.account)}</strong>`, "MetaMask (31337)", true);
    showToast("Kết nối MetaMask thành công!", "success");
    await refreshAll();
  } catch (err) {
    showToast(extractError(err), "error");
  }
}

function updateConnectionBanner(html, badgeText, ok) {
  const banner = $("connection-banner");
  banner.className = `banner ${ok ? "banner-ok" : "banner-info"}`;
  $("connection-status-text").innerHTML = html;
  $("network-badge").textContent = badgeText;
}

// ========================
// Data Fetching & Rendering
// ========================

async function refreshAll() {
  if (!state.managerContract || !state.account) return;
  try {
    const [
      walletBal,
      pStats,
      ownerAddr,
      rPerPoint,
      dCap,
      dCheckIn,
      maxScore,
      platformStats,
    ] = await Promise.all([
      state.tokenContract.methods.balanceOf(state.account).call(),
      state.managerContract.methods.getPlayerStats(state.account).call(),
      state.managerContract.methods.owner().call(),
      state.managerContract.methods.rewardPerPoint().call(),
      state.managerContract.methods.dailyRewardCap().call(),
      state.managerContract.methods.dailyCheckInReward().call(),
      state.managerContract.methods.maxScorePerGame().call(),
      state.managerContract.methods.getPlatformStats().call(),
    ]);

    state.playerStats = pStats;
    state.ownerAddress = ownerAddr;
    state.config = {
      rewardPerPoint: fromWeiNum(rPerPoint),
      dailyRewardCap: fromWeiNum(dCap),
      dailyCheckInReward: fromWeiNum(dCheckIn),
      maxScorePerGame: Number(maxScore),
    };

    // Navbar balances
    $("nav-wallet-balance").textContent = fromWei(walletBal);
    $("nav-pending-rewards").textContent = fromWei(pStats.pendingRewards);

    // Side profile
    $("stat-games-played").textContent = Number(pStats.gamesPlayed);
    $("stat-high-score").textContent = Number(pStats.highScore);
    const boostPct = Number(pStats.boostBps) / 100;
    $("stat-boost").textContent = `+${boostPct}%`;
    $("shop-current-boost").textContent = `+${boostPct}%`;
    $("stat-streak").textContent = `${Number(pStats.checkInStreak)} ngày`;

    const dailyEarned = fromWeiNum(pStats.dailyEarned);
    const cap = state.config.dailyRewardCap;
    $("stat-daily-cap").textContent = `${dailyEarned.toFixed(1)} / ${cap.toFixed(0)} ARENA`;
    $("daily-cap-fill").style.width = `${Math.min(100, (dailyEarned / cap) * 100)}%`;

    // Rewards tab
    $("rw-pending").textContent = fromWei(pStats.pendingRewards);
    $("rw-claimed").textContent = `${fromWei(pStats.claimedRewards)} ARENA`;
    $("rw-total").textContent = `${fromWei(pStats.totalEarned)} ARENA`;
    $("rw-streak").textContent = Number(pStats.checkInStreak);
    $("rw-checkin-base").textContent = `${state.config.dailyCheckInReward} ARENA`;
    $("btn-quick-checkin").textContent = `📅 Điểm danh hàng ngày (+${state.config.dailyCheckInReward} ARENA)`;

    // Admin stats
    $("adm-pool-balance").textContent = `${fromWei(platformStats._poolBalance)} ARENA`;
    $("adm-total-players").textContent = Number(platformStats._totalPlayers);
    $("adm-total-games").textContent = Number(platformStats._totalGamesPlayed);
    $("adm-distributed").textContent = `${fromWei(platformStats._totalRewardsDistributed)} / ${fromWei(platformStats._totalRewardsClaimed)}`;
    $("adm-recycled").textContent = `${fromWei(platformStats._totalTokensRecycled)} ARENA`;
    $("adm-paused-status").textContent = platformStats._isPaused ? "PAUSED ⏸️" : "Active ✅";
    $("adm-paused-status").className = platformStats._isPaused ? "text-gold" : "text-green";

    // Admin form defaults
    $("cfg-per-point").value = state.config.rewardPerPoint;
    $("cfg-daily-cap").value = state.config.dailyRewardCap;
    $("cfg-checkin").value = state.config.dailyCheckInReward;
    $("cfg-max-score").value = state.config.maxScorePerGame;

    const isOwner = state.account.toLowerCase() === ownerAddr.toLowerCase();
    $("admin-warning").classList.toggle("hidden", isOwner);

    await Promise.all([renderQuests(), renderShopAndInventory(), renderLeaderboard()]);
  } catch (err) {
    console.error("Refresh error:", err);
  }
}

async function renderQuests() {
  const [quests, statuses] = await Promise.all([
    state.managerContract.methods.getAllQuests().call(),
    state.managerContract.methods.getPlayerQuestStatuses(state.account).call(),
  ]);

  const p = state.playerStats;
  const grid = $("quests-grid");

  if (!quests.length) {
    grid.innerHTML = `<p class="muted">Chưa có nhiệm vụ nào.</p>`;
    return;
  }

  grid.innerHTML = quests
    .map((q, idx) => {
      const qType = Number(q.questType);
      const target = Number(q.targetValue);
      const claimed = statuses[idx];

      let current = 0;
      let unit = "";
      if (qType === 0) {
        current = Number(p.highScore);
        unit = "điểm";
      } else if (qType === 1) {
        current = Number(p.gamesPlayed);
        unit = "trận";
      } else if (qType === 2) {
        current = Number(p.checkInStreak);
        unit = "ngày";
      } else if (qType === 3) {
        current = Number(p.nftsOwned);
        unit = "NFT";
      }

      const eligible = q.active && !claimed && current >= target;
      const pct = Math.min(100, Math.round((current / target) * 100));

      return `
        <div class="item-card ${claimed ? "claimed" : ""}">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <strong>${q.title}</strong>
              <span class="text-gold mono">+${fromWei(q.rewardAmount)} ARENA</span>
            </div>
            <p class="muted small" style="margin-top:6px;">${q.description}</p>
            <div class="cap-header" style="margin-top:12px;">
              <span>Tiến độ: ${Math.min(current, target)} / ${target} ${unit}</span>
              <span>${pct}%</span>
            </div>
            <div class="progress-bar">
              <div class="progress-fill" style="width:${pct}%"></div>
            </div>
          </div>
          <button
            class="btn ${claimed ? "btn-secondary" : eligible ? "btn-success" : "btn-secondary"} full-width"
            data-claim-quest="${q.id}"
            ${!eligible ? "disabled" : ""}
          >
            ${claimed ? "✅ Đã nhận thưởng" : !q.active ? "Đã tắt" : eligible ? "🎁 Nhận thưởng nhiệm vụ" : "Chưa đạt điều kiện"}
          </button>
        </div>
      `;
    })
    .join("");

  grid.querySelectorAll("[data-claim-quest]").forEach((btn) => {
    btn.addEventListener("click", () => handleClaimQuest(btn.dataset.claimQuest));
  });
}

async function renderShopAndInventory() {
  const items = await state.managerContract.methods.getAllShopItems().call();
  const shopGrid = $("shop-grid");

  shopGrid.innerHTML = items
    .filter((it) => it.active)
    .map(
      (it) => `
      <div class="item-card">
        <div>
          <div class="item-icon">${it.icon}</div>
          <strong>${it.name}</strong>
          <p class="muted small" style="margin-top:4px;">${it.description}</p>
          <div class="item-meta">
            <span class="text-cyan">Boost: <strong>+${Number(it.boostBps) / 100}%</strong></span>
            <span class="text-gold mono"><strong>${fromWei(it.price)} ARENA</strong></span>
          </div>
        </div>
        <button class="btn btn-primary full-width" data-buy-item="${it.id}" data-price="${it.price}">
          🛒 Mua NFT Relic
        </button>
      </div>
    `
    )
    .join("");

  shopGrid.querySelectorAll("[data-buy-item]").forEach((btn) => {
    btn.addEventListener("click", () => handleBuyItem(btn.dataset.buyItem, btn.dataset.price));
  });

  // Inventory
  const tokenIds = await state.nftContract.methods.getPlayerTokens(state.account).call();
  const invGrid = $("inventory-grid");
  if (!tokenIds.length) {
    invGrid.innerHTML = `<p class="muted">Bạn chưa sở hữu vật phẩm NFT nào. Hãy kiếm ARENA và mua NFT ở trên!</p>`;
    return;
  }

  const details = await Promise.all(
    tokenIds.map(async (tid) => {
      const info = await state.nftContract.methods.itemDetails(tid).call();
      return { tokenId: Number(tid), ...info };
    })
  );

  invGrid.innerHTML = details
    .map(
      (nft) => `
      <div class="item-card">
        <div>
          <span class="card-tag">ERC-721 #${nft.tokenId}</span>
          <div style="font-size:17px;font-weight:700;">${nft.name}</div>
          <div class="item-meta">
            <span class="text-cyan">Reward Boost: +${Number(nft.boostBps) / 100}%</span>
          </div>
        </div>
        <span class="muted small">Đang kích hoạt tự động</span>
      </div>
    `
    )
    .join("");
}

async function renderLeaderboard() {
  const entries = await state.managerContract.methods.getLeaderboard().call();
  const tbody = $("leaderboard-body");

  if (!entries.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="muted center">Chưa có người chơi nào ghi điểm.</td></tr>`;
    return;
  }

  const sorted = [...entries].sort((a, b) => Number(b.totalEarned) - Number(a.totalEarned));
  const medals = ["🥇", "🥈", "🥉"];

  tbody.innerHTML = sorted
    .map((e, i) => {
      const isMe = e.player.toLowerCase() === state.account.toLowerCase();
      return `
        <tr style="${isMe ? "background:rgba(99,102,241,0.14);" : ""}">
          <td><strong>${medals[i] || `#${i + 1}`}</strong></td>
          <td class="mono">${shortAddr(e.player)} ${isMe ? '<span class="badge-p2e">Bạn</span>' : ""}</td>
          <td class="mono">${Number(e.highScore)}</td>
          <td class="mono">${Number(e.gamesPlayed)}</td>
          <td class="text-cyan mono">+${Number(e.boostBps) / 100}%</td>
          <td class="text-gold mono"><strong>${fromWei(e.totalEarned)} ARENA</strong></td>
        </tr>
      `;
    })
    .join("");
}

// ========================
// Contract Transactions
// ========================

function requireConnected() {
  if (!state.account || !state.managerContract) {
    showToast("Vui lòng kết nối ví (Local Demo hoặc MetaMask) trước!", "error");
    return false;
  }
  return true;
}

async function handleSubmitScore() {
  if (!requireConnected()) return;
  if (state.lastGameScore <= 0) {
    showToast("Điểm số phải lớn hơn 0 để gửi lên Blockchain!", "error");
    return;
  }
  try {
    const btn = $("btn-submit-score");
    btn.disabled = true;
    btn.textContent = "⏳ Đang gửi giao dịch...";

    const receipt = await state.managerContract.methods
      .submitGameResult(state.lastGameScore)
      .send({ from: state.account });

    addTxLog(`Gửi điểm ${state.lastGameScore} (Submit Score)`, receipt.transactionHash);
    showToast(`Gửi điểm thành công! Phần thưởng đã được cộng vào Chờ nhận.`, "success");
    btn.classList.add("hidden");
    btn.disabled = false;
    btn.textContent = "⛓️ Gửi điểm & Nhận thưởng";
    await refreshAll();
  } catch (err) {
    showToast(extractError(err), "error");
    $("btn-submit-score").disabled = false;
    $("btn-submit-score").textContent = "⛓️ Gửi điểm & Nhận thưởng";
  }
}

async function handleDailyCheckIn() {
  if (!requireConnected()) return;
  try {
    const receipt = await state.managerContract.methods
      .dailyCheckIn()
      .send({ from: state.account });
    addTxLog("Điểm danh hàng ngày (Daily Check-In)", receipt.transactionHash);
    showToast("Điểm danh thành công! Phần thưởng đã cộng vào Chờ nhận.", "success");
    await refreshAll();
  } catch (err) {
    showToast(extractError(err), "error");
  }
}

async function handleClaimRewards() {
  if (!requireConnected()) return;
  try {
    const receipt = await state.managerContract.methods
      .claimRewards()
      .send({ from: state.account });
    addTxLog("Rút ARENA về ví (Claim Rewards)", receipt.transactionHash);
    showToast("Claim ARENA thành công! Token đã chuyển về ví của bạn.", "success");
    await refreshAll();
  } catch (err) {
    showToast(extractError(err), "error");
  }
}

async function handleClaimQuest(questId) {
  if (!requireConnected()) return;
  try {
    const receipt = await state.managerContract.methods
      .claimQuest(questId)
      .send({ from: state.account });
    addTxLog(`Nhận thưởng Nhiệm vụ #${questId}`, receipt.transactionHash);
    showToast("Nhận thưởng nhiệm vụ thành công!", "success");
    await refreshAll();
  } catch (err) {
    showToast(extractError(err), "error");
  }
}

async function handleBuyItem(itemId, priceWei) {
  if (!requireConnected()) return;
  try {
    const managerAddr = contractsData.contracts.RewardManager.address;
    showToast("Bước 1/2: Phê duyệt ARENA (ERC-20 Approve)...", "info");
    await state.tokenContract.methods
      .approve(managerAddr, priceWei)
      .send({ from: state.account });

    showToast("Bước 2/2: Đang đúc vật phẩm NFT...", "info");
    const receipt = await state.managerContract.methods
      .buyShopItem(itemId)
      .send({ from: state.account });

    addTxLog(`Mua NFT Relic #${itemId}`, receipt.transactionHash);
    showToast("Mua NFT thành công! Hệ số Reward Boost đã được nâng cấp.", "success");
    await refreshAll();
  } catch (err) {
    showToast(extractError(err), "error");
  }
}

// Admin actions
async function handleMintPool() {
  if (!requireConnected()) return;
  const amt = $("inp-mint-pool").value;
  try {
    const receipt = await state.managerContract.methods
      .mintToRewardPool(toWei(amt))
      .send({ from: state.account });
    addTxLog(`Admin Mint ${amt} ARENA vào Pool`, receipt.transactionHash);
    showToast(`Đã nạp thêm ${amt} ARENA vào Quỹ phần thưởng!`, "success");
    await refreshAll();
  } catch (err) {
    showToast(extractError(err), "error");
  }
}

async function handlePause(shouldPause) {
  if (!requireConnected()) return;
  try {
    const method = shouldPause ? "pause" : "unpause";
    const receipt = await state.managerContract.methods[method]().send({ from: state.account });
    addTxLog(`Admin ${shouldPause ? "Tạm dừng" : "Mở lại"} hệ thống`, receipt.transactionHash);
    showToast(shouldPause ? "Hệ thống đã tạm dừng." : "Hệ thống đã hoạt động trở lại!", "success");
    await refreshAll();
  } catch (err) {
    showToast(extractError(err), "error");
  }
}

async function handleSaveConfig() {
  if (!requireConnected()) return;
  try {
    const perPoint = toWei($("cfg-per-point").value);
    const dailyCap = toWei($("cfg-daily-cap").value);
    const checkIn = toWei($("cfg-checkin").value);
    const maxScore = Number($("cfg-max-score").value);

    const receipt = await state.managerContract.methods
      .setRewardConfig(perPoint, dailyCap, checkIn, maxScore)
      .send({ from: state.account });
    addTxLog("Admin cập nhật cấu hình thưởng", receipt.transactionHash);
    showToast("Cập nhật cấu hình phần thưởng thành công!", "success");
    await refreshAll();
  } catch (err) {
    showToast(extractError(err), "error");
  }
}

async function handleCreateQuest() {
  if (!requireConnected()) return;
  try {
    const title = $("q-title").value.trim();
    const desc = $("q-desc").value.trim();
    const type = Number($("q-type").value);
    const target = Number($("q-target").value);
    const reward = toWei($("q-reward").value);

    if (!title) {
      showToast("Vui lòng nhập tên nhiệm vụ!", "error");
      return;
    }

    const receipt = await state.managerContract.methods
      .createQuest(title, desc, type, target, reward)
      .send({ from: state.account });
    addTxLog(`Admin tạo nhiệm vụ "${title}"`, receipt.transactionHash);
    showToast("Đã tạo nhiệm vụ mới lên Smart Contract!", "success");
    $("q-title").value = "";
    $("q-desc").value = "";
    await refreshAll();
  } catch (err) {
    showToast(extractError(err), "error");
  }
}

// ========================
// Game Integration & Events
// ========================

const game = new CyberCoinGame($("game-canvas"), {
  onHudUpdate: ({ score, timeLeft, lives }) => {
    $("hud-score").textContent = score;
    $("hud-time").textContent = `${timeLeft}s`;
    $("hud-lives").textContent = lives > 0 ? "❤️".repeat(lives) : "💀";
  },
  onGameOver: (finalScore) => {
    state.lastGameScore = finalScore;
    const boostBps = state.playerStats ? Number(state.playerStats.boostBps) : 0;
    const estReward = finalScore * state.config.rewardPerPoint * (1 + boostBps / 10000);

    $("overlay-title").textContent = finalScore > 0 ? "Hoàn thành trận đấu!" : "Thử lại nhé!";
    $("overlay-desc").textContent =
      finalScore > 0
        ? "Gửi kết quả lên Smart Contract RewardManager để nhận ARENA token."
        : "Bạn chưa ghi được điểm nào. Hãy thu thập Tinh Thể Vàng và Đá Quý Tím!";
    $("res-score").textContent = finalScore;
    $("res-boost").textContent = `+${boostBps / 100}%`;
    $("res-reward").textContent = `${estReward.toFixed(2)} ARENA`;

    $("overlay-result").classList.remove("hidden");
    $("btn-start-game").textContent = "🔄 Chơi lại";
    $("btn-submit-score").classList.toggle("hidden", finalScore <= 0);
    $("game-overlay").classList.remove("hidden");
  },
});

// Tab switching
document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    $(`tab-${btn.dataset.tab}`).classList.add("active");
  });
});

// Bind buttons
$("btn-connect-local").addEventListener("click", connectLocalDemo);
$("btn-connect-metamask").addEventListener("click", connectMetaMask);
$("local-account-select").addEventListener("change", async (e) => {
  state.account = e.target.value;
  updateConnectionBanner(`Đã kết nối Local Hardhat Node · Ví: <strong>${shortAddr(state.account)}</strong>`, "Hardhat Local (31337)", true);
  await refreshAll();
});

$("btn-start-game").addEventListener("click", () => {
  $("game-overlay").classList.add("hidden");
  game.start(state.config.maxScorePerGame);
});
$("btn-submit-score").addEventListener("click", handleSubmitScore);
$("btn-quick-checkin").addEventListener("click", handleDailyCheckIn);
$("btn-daily-checkin").addEventListener("click", handleDailyCheckIn);
$("btn-quick-claim").addEventListener("click", handleClaimRewards);
$("btn-claim-rewards").addEventListener("click", handleClaimRewards);
$("btn-refresh-leaderboard").addEventListener("click", renderLeaderboard);

$("btn-mint-pool").addEventListener("click", handleMintPool);
$("btn-pause").addEventListener("click", () => handlePause(true));
$("btn-unpause").addEventListener("click", () => handlePause(false));
$("btn-save-config").addEventListener("click", handleSaveConfig);
$("btn-create-quest").addEventListener("click", handleCreateQuest);
