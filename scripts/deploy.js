const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  console.log("Deploying P2E Game Platform with account:", deployer.address);

  // 1. Deploy P2EToken (ArenaGold - ARENA)
  const P2EToken = await hre.ethers.getContractFactory("P2EToken");
  const p2eToken = await P2EToken.deploy(deployer.address);
  await p2eToken.waitForDeployment();
  const tokenAddress = await p2eToken.getAddress();
  console.log("P2EToken deployed to:", tokenAddress);

  // 2. Deploy GameItemNFT (Arena Relic - RELIC)
  const GameItemNFT = await hre.ethers.getContractFactory("GameItemNFT");
  const gameItemNFT = await GameItemNFT.deploy(deployer.address);
  await gameItemNFT.waitForDeployment();
  const nftAddress = await gameItemNFT.getAddress();
  console.log("GameItemNFT deployed to:", nftAddress);

  // 3. Deploy RewardManager
  const RewardManager = await hre.ethers.getContractFactory("RewardManager");
  const rewardManager = await RewardManager.deploy(
    tokenAddress,
    nftAddress,
    deployer.address
  );
  await rewardManager.waitForDeployment();
  const rewardManagerAddress = await rewardManager.getAddress();
  console.log("RewardManager deployed to:", rewardManagerAddress);

  // 4. Grant MINTER_ROLE to RewardManager on both P2EToken and GameItemNFT
  const MINTER_ROLE = await p2eToken.MINTER_ROLE();
  await (await p2eToken.grantRole(MINTER_ROLE, rewardManagerAddress)).wait();
  await (await gameItemNFT.grantRole(MINTER_ROLE, rewardManagerAddress)).wait();
  console.log("Granted MINTER_ROLE to RewardManager");

  // 5. Fund the Reward Pool with 500,000 ARENA
  const initialPoolFund = hre.ethers.parseEther("500000");
  await (await p2eToken.approve(rewardManagerAddress, initialPoolFund)).wait();
  await (await rewardManager.fundRewardPool(initialPoolFund)).wait();
  console.log("Funded Reward Pool with 500,000 ARENA");

  // 6. Seed Default Quests
  const defaultQuests = [
    {
      title: "Tân Thủ Ra Trận",
      description: "Hoàn thành trận đấu đầu tiên trong Arena để nhận thưởng khởi đầu.",
      questType: 1, // GAMES_PLAYED
      targetValue: 1,
      rewardAmount: hre.ethers.parseEther("20"),
    },
    {
      title: "Thợ Săn Tinh Thể",
      description: "Đạt điểm cao từ 150 điểm trở lên trong một trận đấu.",
      questType: 0, // MIN_SCORE
      targetValue: 150,
      rewardAmount: hre.ethers.parseEther("50"),
    },
    {
      title: "Chiến Binh Bền Bỉ",
      description: "Hoàn thành tổng cộng 3 trận đấu trên nền tảng.",
      questType: 1, // GAMES_PLAYED
      targetValue: 3,
      rewardAmount: hre.ethers.parseEther("75"),
    },
    {
      title: "Điểm Danh Chăm Chỉ",
      description: "Thực hiện điểm danh hàng ngày ít nhất 1 lần.",
      questType: 2, // CHECKIN_STREAK
      targetValue: 1,
      rewardAmount: hre.ethers.parseEther("30"),
    },
    {
      title: "Nhà Sưu Tầm NFT",
      description: "Mua và sở hữu ít nhất 1 vật phẩm NFT Relic trong Cửa hàng.",
      questType: 3, // OWN_NFT
      targetValue: 1,
      rewardAmount: hre.ethers.parseEther("100"),
    },
  ];

  for (const q of defaultQuests) {
    await (
      await rewardManager.createQuest(
        q.title,
        q.description,
        q.questType,
        q.targetValue,
        q.rewardAmount
      )
    ).wait();
  }
  console.log(`Seeded ${defaultQuests.length} default quests`);

  // 7. Seed Default NFT Shop Items
  const defaultShopItems = [
    {
      name: "Plasma Blade",
      description: "Thanh kiếm năng lượng tăng +10% lượng ARENA kiếm được mỗi trận.",
      icon: "⚔️",
      price: hre.ethers.parseEther("40"),
      boostBps: 1000,
      metadataURI: "ipfs://arena-relic/plasma-blade.json",
    },
    {
      name: "Quantum Shield",
      description: "Khiên lượng tử bảo vệ chiến binh và tăng +20% phần thưởng.",
      icon: "🛡️",
      price: hre.ethers.parseEther("80"),
      boostBps: 2000,
      metadataURI: "ipfs://arena-relic/quantum-shield.json",
    },
    {
      name: "Void Ring",
      description: "Nhẫn hư không hiếm giúp tăng mạnh +35% tốc độ kiếm token.",
      icon: "💍",
      price: hre.ethers.parseEther("150"),
      boostBps: 3500,
      metadataURI: "ipfs://arena-relic/void-ring.json",
    },
    {
      name: "Mythic Crown",
      description: "Vương miện huyền thoại của nhà vô địch, tăng +50% phần thưởng.",
      icon: "👑",
      price: hre.ethers.parseEther("300"),
      boostBps: 5000,
      metadataURI: "ipfs://arena-relic/mythic-crown.json",
    },
  ];

  for (const item of defaultShopItems) {
    await (
      await rewardManager.createShopItem(
        item.name,
        item.description,
        item.icon,
        item.price,
        item.boostBps,
        item.metadataURI
      )
    ).wait();
  }
  console.log(`Seeded ${defaultShopItems.length} NFT shop items`);

  // 8. Export Contract Addresses & ABIs to Frontend
  const tokenArtifact = await hre.artifacts.readArtifact("P2EToken");
  const nftArtifact = await hre.artifacts.readArtifact("GameItemNFT");
  const managerArtifact = await hre.artifacts.readArtifact("RewardManager");

  const network = await hre.ethers.provider.getNetwork();
  const exportData = {
    chainId: Number(network.chainId),
    deployer: deployer.address,
    contracts: {
      P2EToken: {
        address: tokenAddress,
        abi: tokenArtifact.abi,
      },
      GameItemNFT: {
        address: nftAddress,
        abi: nftArtifact.abi,
      },
      RewardManager: {
        address: rewardManagerAddress,
        abi: managerArtifact.abi,
      },
    },
  };

  const frontendSrcDir = path.join(__dirname, "..", "frontend", "src");
  fs.mkdirSync(frontendSrcDir, { recursive: true });
  const outputPath = path.join(frontendSrcDir, "contracts.json");
  fs.writeFileSync(outputPath, JSON.stringify(exportData, null, 2));
  console.log("Exported contracts ABI & addresses to:", outputPath);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
