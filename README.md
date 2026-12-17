# ⚡ ArenaGold P2E — Nền tảng Play-to-Earn Game trên Blockchain

**Đề tài:** Xây dựng platform cho "Play-to-Earn" game  
**Yêu cầu:** Người chơi kiếm token; hệ thống quản lý phần thưởng.  
**Công nghệ sử dụng:** Solidity, OpenZeppelin, Web3.js (kèm Hardhat & Vite)

---

## 1. Kiến trúc hệ thống

### Smart Contracts (Solidity `0.8.24` + OpenZeppelin v5)
1. **`contracts/P2EToken.sol` (ERC-20 — ArenaGold `ARENA`)**
   - Kế thừa `ERC20`, `ERC20Burnable`, `AccessControl` từ OpenZeppelin.
   - Giới hạn tổng cung tối đa `MAX_SUPPLY = 10,000,000 ARENA` chống lạm phát.
   - Phân quyền `MINTER_ROLE` chặt chẽ cho `RewardManager` và Admin.

2. **`contracts/GameItemNFT.sol` (ERC-721 — Arena Relic `RELIC`)**
   - Kế thừa `ERC721`, `ERC721URIStorage`, `AccessControl`.
   - Lưu trữ metadata vật phẩm NFT trong game (`name`, `boostBps`, `mintedAt`) và danh sách NFT của từng người chơi.

3. **`contracts/RewardManager.sol` (Hệ thống Quản lý Phần thưởng)**
   - Kế thừa `Ownable`, `ReentrancyGuard`, `Pausable` từ OpenZeppelin.
   - **Kiếm token từ Gameplay (`submitGameResult`)**: Quy đổi điểm chơi game thành `ARENA`, nhân thêm hệ số thưởng từ NFT Boost và áp dụng giới hạn thưởng hàng ngày (`dailyRewardCap`) chống gian lận.
   - **Điểm danh hàng ngày (`dailyCheckIn`)**: Thưởng theo chuỗi ngày liên tiếp (+10%/ngày, tối đa +100%).
   - **Rút phần thưởng (`claimRewards`)**: Chuyển `ARENA` từ Quỹ phần thưởng (Reward Pool) về ví người chơi.
   - **Hệ thống Nhiệm vụ (`createQuest`, `claimQuest`)**: 4 loại điều kiện (`MIN_SCORE`, `GAMES_PLAYED`, `CHECKIN_STREAK`, `OWN_NFT`).
   - **Cửa hàng NFT & Token Sink (`buyShopItem`)**: Người chơi dùng `ARENA` mua NFT tăng tốc độ kiếm token; toàn bộ token chi tiêu được thu hồi về lại Quỹ phần thưởng giúp cân bằng kinh tế game.
   - **Bảng xếp hạng On-chain (`getLeaderboard`)** & **Quản trị hệ thống** (cấu hình tỷ lệ thưởng, nạp/mint quỹ thưởng, tạm dừng khẩn cấp `pause/unpause`).

### Frontend DApp (Web3.js v4 + HTML5 Canvas)
- **🎮 Cyber Coin Dash**: Mini-game tương tác trực tiếp trên trình duyệt (điều khiển bằng chuột hoặc phím mũi tên/WASD).
- **🎁 Phần thưởng & Nhiệm vụ**: Xem số dư chờ nhận, rút ARENA về ví, điểm danh hàng ngày, theo dõi tiến độ và nhận thưởng nhiệm vụ.
- **🛒 Cửa hàng NFT & Túi đồ**: Phê duyệt ERC-20 (`approve`) và mua NFT Relic (`buyShopItem`) bằng Web3.js.
- **🏆 Bảng xếp hạng**: Hiển thị top người chơi trực tiếp từ Smart Contract.
- **⚙️ Bảng Quản trị (Admin)**: Quản lý Quỹ thưởng, tỷ lệ quy đổi, giới hạn ngày, tạo nhiệm vụ mới và Pause/Unpause hợp đồng.
- Hỗ trợ cả **🦊 MetaMask** và **⚡ Local Demo Mode** (kết nối trực tiếp tới các tài khoản Hardhat Local qua Web3.js RPC).

---

## 2. Hướng dẫn cài đặt và chạy dự án

### Bước 1: Cài đặt thư viện (chỉ làm 1 lần đầu)
```bash
npm install
```

### Bước 2: Chạy toàn bộ dự án chỉ với 1 lệnh duy nhất
```bash
npm start
```
Lệnh `npm start` sẽ tự động làm tuần tự cả 3 việc:
1. Khởi động **Hardhat Local Blockchain** (`http://127.0.0.1:8545`, Chain ID `31337`).
2. Tự động **Deploy Smart Contracts** (`P2EToken`, `GameItemNFT`, `RewardManager`), nạp sẵn `500,000 ARENA` vào Quỹ thưởng, tạo 5 nhiệm vụ + 4 vật phẩm NFT và cập nhật `frontend/src/contracts.json`.
3. Khởi động **Frontend Web3.js DApp** và tự động mở trình duyệt tại **`http://localhost:5173`**.

*(Nhấn `Ctrl + C` trong terminal để dừng toàn bộ hệ thống).*

---

### Các lệnh khác (tùy chọn)
- Biên dịch Smart Contracts: `npm run compile`
- Chạy Unit Test (11 test cases): `npm test`
- Chạy riêng từng phần: `npm run node` -> `npm run deploy:local` -> `npm run dev`
