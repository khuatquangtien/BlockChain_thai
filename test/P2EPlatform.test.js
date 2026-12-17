const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("Play-to-Earn Game Platform", function () {
  let p2eToken, gameItemNFT, rewardManager;
  let owner, player1, player2;

  beforeEach(async function () {
    [owner, player1, player2] = await ethers.getSigners();

    const P2EToken = await ethers.getContractFactory("P2EToken");
    p2eToken = await P2EToken.deploy(owner.address);

    const GameItemNFT = await ethers.getContractFactory("GameItemNFT");
    gameItemNFT = await GameItemNFT.deploy(owner.address);

    const RewardManager = await ethers.getContractFactory("RewardManager");
    rewardManager = await RewardManager.deploy(
      await p2eToken.getAddress(),
      await gameItemNFT.getAddress(),
      owner.address
    );

    const MINTER_ROLE = await p2eToken.MINTER_ROLE();
    await p2eToken.grantRole(MINTER_ROLE, await rewardManager.getAddress());
    await gameItemNFT.grantRole(MINTER_ROLE, await rewardManager.getAddress());

    // Fund Reward Pool with 100,000 ARENA
    const fundAmount = ethers.parseEther("100000");
    await p2eToken.approve(await rewardManager.getAddress(), fundAmount);
    await rewardManager.fundRewardPool(fundAmount);
  });

  describe("P2EToken (ERC-20)", function () {
    it("should initialize with name, symbol, and initial supply", async function () {
      expect(await p2eToken.name()).to.equal("ArenaGold");
      expect(await p2eToken.symbol()).to.equal("ARENA");
      expect(await p2eToken.totalSupply()).to.equal(ethers.parseEther("1000000"));
    });

    it("should prevent unauthorized minting", async function () {
      await expect(
        p2eToken.connect(player1).mint(player1.address, ethers.parseEther("100"))
      ).to.be.reverted;
    });

    it("should enforce MAX_SUPPLY cap", async function () {
      const maxSupply = await p2eToken.MAX_SUPPLY();
      await expect(
        p2eToken.mint(owner.address, maxSupply)
      ).to.be.revertedWithCustomError(p2eToken, "MaxSupplyExceeded");
    });
  });

  describe("Gameplay & Reward Earning", function () {
    it("should allow players to submit scores and claim ARENA rewards", async function () {
      // Default rewardPerPoint = 0.1 ARENA -> score 200 = 20 ARENA
      await rewardManager.connect(player1).submitGameResult(200);

      const stats = await rewardManager.getPlayerStats(player1.address);
      expect(stats.gamesPlayed).to.equal(1n);
      expect(stats.highScore).to.equal(200n);
      expect(stats.pendingRewards).to.equal(ethers.parseEther("20"));

      await rewardManager.connect(player1).claimRewards();
      expect(await p2eToken.balanceOf(player1.address)).to.equal(
        ethers.parseEther("20")
      );

      const statsAfter = await rewardManager.getPlayerStats(player1.address);
      expect(statsAfter.pendingRewards).to.equal(0n);
      expect(statsAfter.claimedRewards).to.equal(ethers.parseEther("20"));
    });

    it("should reject scores of 0 or above maxScorePerGame", async function () {
      await expect(
        rewardManager.connect(player1).submitGameResult(0)
      ).to.be.revertedWith("Score must be greater than 0");

      await expect(
        rewardManager.connect(player1).submitGameResult(1001)
      ).to.be.revertedWith("Score exceeds max allowed per game");
    });

    it("should enforce daily gameplay reward cap", async function () {
      // Cap is 500 ARENA/day. Each score of 1000 yields 100 ARENA.
      for (let i = 0; i < 5; i++) {
        await rewardManager.connect(player1).submitGameResult(1000);
      }

      await expect(
        rewardManager.connect(player1).submitGameResult(100)
      ).to.be.revertedWith("Daily gameplay reward cap reached");

      // Advance 1 day -> cap resets
      await time.increase(24 * 60 * 60 + 1);
      await rewardManager.connect(player1).submitGameResult(100);
      const stats = await rewardManager.getPlayerStats(player1.address);
      expect(stats.gamesPlayed).to.equal(6n);
    });
  });

  describe("Daily Check-In Streak", function () {
    it("should reward daily check-in and increase streak bonus on consecutive days", async function () {
      await rewardManager.connect(player1).dailyCheckIn();
      let stats = await rewardManager.getPlayerStats(player1.address);
      expect(stats.checkInStreak).to.equal(1n);
      expect(stats.pendingRewards).to.equal(ethers.parseEther("25"));

      // Cannot check in twice within 24 hours
      await expect(
        rewardManager.connect(player1).dailyCheckIn()
      ).to.be.revertedWith("Already checked in today");

      // Next day -> streak 2 (+10% = 27.5 ARENA)
      await time.increase(24 * 60 * 60 + 5);
      await rewardManager.connect(player1).dailyCheckIn();
      stats = await rewardManager.getPlayerStats(player1.address);
      expect(stats.checkInStreak).to.equal(2n);
      expect(stats.pendingRewards).to.equal(ethers.parseEther("52.5"));
    });
  });

  describe("Quest System", function () {
    it("should allow admin to create quests and players to claim when eligible", async function () {
      await rewardManager.createQuest(
        "Score 100+",
        "Reach score 100",
        0, // MIN_SCORE
        100,
        ethers.parseEther("50")
      );

      // Not yet eligible
      await expect(
        rewardManager.connect(player1).claimQuest(0)
      ).to.be.revertedWith("Quest requirements not met");

      // Play and reach score 120
      await rewardManager.connect(player1).submitGameResult(120);
      await rewardManager.connect(player1).claimQuest(0);

      const stats = await rewardManager.getPlayerStats(player1.address);
      // 12 ARENA from game + 50 ARENA from quest = 62 ARENA
      expect(stats.pendingRewards).to.equal(ethers.parseEther("62"));

      // Cannot claim twice
      await expect(
        rewardManager.connect(player1).claimQuest(0)
      ).to.be.revertedWith("Quest already claimed");
    });
  });

  describe("NFT Shop & Reward Boost", function () {
    it("should let players buy NFTs with ARENA and apply reward boost multiplier", async function () {
      await rewardManager.createShopItem(
        "Plasma Blade",
        "+20% boost",
        "⚔️",
        ethers.parseEther("40"),
        2000, // +20%
        "ipfs://plasma-blade"
      );

      // Earn 50 ARENA and claim
      await rewardManager.connect(player1).submitGameResult(500);
      await rewardManager.connect(player1).claimRewards();

      // Approve and buy NFT
      await p2eToken
        .connect(player1)
        .approve(await rewardManager.getAddress(), ethers.parseEther("40"));
      await rewardManager.connect(player1).buyShopItem(0);

      expect(await gameItemNFT.ownerOf(1)).to.equal(player1.address);
      expect(await p2eToken.balanceOf(player1.address)).to.equal(
        ethers.parseEther("10")
      );

      // Next game with score 100 -> base 10 ARENA + 20% boost = 12 ARENA
      await rewardManager.connect(player1).submitGameResult(100);
      const stats = await rewardManager.getPlayerStats(player1.address);
      expect(stats.pendingRewards).to.equal(ethers.parseEther("12"));
      expect(stats.boostBps).to.equal(2000n);
    });
  });

  describe("Admin & Security Controls", function () {
    it("should allow owner to pause/unpause and update reward config", async function () {
      await rewardManager.pause();
      await expect(
        rewardManager.connect(player1).submitGameResult(100)
      ).to.be.reverted;

      await rewardManager.unpause();
      await rewardManager.setRewardConfig(
        ethers.parseEther("0.2"),
        ethers.parseEther("1000"),
        ethers.parseEther("50"),
        2000
      );

      await rewardManager.connect(player2).submitGameResult(100);
      const stats = await rewardManager.getPlayerStats(player2.address);
      expect(stats.pendingRewards).to.equal(ethers.parseEther("20"));
    });

    it("should prevent non-owners from calling admin functions", async function () {
      await expect(rewardManager.connect(player1).pause()).to.be.reverted;
      await expect(
        rewardManager.connect(player1).mintToRewardPool(ethers.parseEther("100"))
      ).to.be.reverted;
    });
  });
});
