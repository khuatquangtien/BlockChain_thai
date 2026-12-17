// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";
import "./P2EToken.sol";
import "./GameItemNFT.sol";

/**
 * @title RewardManager
 * @notice Core Play-to-Earn Reward Management System:
 *         - Game session rewards with NFT boost multipliers & daily caps
 *         - Daily check-in streak rewards
 *         - Configurable Quest / Milestone system
 *         - Sustainable NFT Shop (token sink back into the reward pool)
 *         - On-chain Leaderboard & Admin Reward Pool management
 */
contract RewardManager is Ownable, ReentrancyGuard, Pausable {
    P2EToken public immutable rewardToken;
    GameItemNFT public immutable gameItemNFT;

    // Reward configuration
    uint256 public rewardPerPoint = 1 * 10 ** 17;      // 0.1 ARENA per score point
    uint256 public dailyRewardCap = 500 * 10 ** 18;    // Max 500 ARENA/day from gameplay
    uint256 public dailyCheckInReward = 25 * 10 ** 18; // 25 ARENA base daily check-in
    uint256 public maxScorePerGame = 1000;             // Anti-cheat max score per session
    uint256 public constant MAX_BOOST_BPS = 10000;     // Max +100% boost (10000 bps)

    // Platform metrics
    uint256 public totalGamesPlayed;
    uint256 public totalRewardsDistributed;
    uint256 public totalRewardsClaimed;
    uint256 public totalTokensRecycled; // Tokens spent in shop and returned to reward pool

    struct PlayerStats {
        bool registered;
        uint256 gamesPlayed;
        uint256 highScore;
        uint256 totalEarned;
        uint256 pendingRewards;
        uint256 claimedRewards;
        uint256 lastCheckIn;
        uint256 checkInStreak;
        uint256 lastEarnDay;
        uint256 dailyEarned;
        uint256 boostBps; // Bonus multiplier in basis points (1000 = +10%)
        uint256 nftsOwned;
    }

    enum QuestType {
        MIN_SCORE,
        GAMES_PLAYED,
        CHECKIN_STREAK,
        OWN_NFT
    }

    struct Quest {
        uint256 id;
        string title;
        string description;
        QuestType questType;
        uint256 targetValue;
        uint256 rewardAmount;
        bool active;
    }

    struct ShopItem {
        uint256 id;
        string name;
        string description;
        string icon;
        uint256 price;
        uint256 boostBps;
        string metadataURI;
        bool active;
    }

    struct LeaderboardEntry {
        address player;
        uint256 highScore;
        uint256 totalEarned;
        uint256 gamesPlayed;
        uint256 boostBps;
    }

    mapping(address => PlayerStats) public players;
    address[] public playerList;

    Quest[] public quests;
    mapping(address => mapping(uint256 => bool)) public questClaimed;

    ShopItem[] public shopItems;

    // Events
    event GameResultSubmitted(
        address indexed player,
        uint256 score,
        uint256 rewardEarned,
        uint256 boostBps,
        uint256 timestamp
    );
    event DailyCheckInClaimed(
        address indexed player,
        uint256 streak,
        uint256 rewardEarned,
        uint256 timestamp
    );
    event RewardsClaimed(address indexed player, uint256 amount, uint256 timestamp);
    event QuestCreated(uint256 indexed questId, string title, uint256 rewardAmount);
    event QuestToggled(uint256 indexed questId, bool active);
    event QuestClaimed(address indexed player, uint256 indexed questId, uint256 rewardAmount);
    event ShopItemCreated(uint256 indexed itemId, string name, uint256 price, uint256 boostBps);
    event ShopItemToggled(uint256 indexed itemId, bool active);
    event ShopItemPurchased(
        address indexed player,
        uint256 indexed itemId,
        uint256 tokenId,
        uint256 price
    );
    event RewardPoolFunded(address indexed funder, uint256 amount);
    event RewardConfigUpdated(
        uint256 rewardPerPoint,
        uint256 dailyRewardCap,
        uint256 dailyCheckInReward,
        uint256 maxScorePerGame
    );

    constructor(address _rewardToken, address _gameItemNFT, address initialOwner)
        Ownable(initialOwner)
    {
        require(_rewardToken != address(0), "Invalid token address");
        require(_gameItemNFT != address(0), "Invalid NFT address");
        rewardToken = P2EToken(_rewardToken);
        gameItemNFT = GameItemNFT(_gameItemNFT);
    }

    // ========================
    // Internal Helpers
    // ========================

    function _registerPlayerIfNeeded(address player) internal {
        if (!players[player].registered) {
            players[player].registered = true;
            playerList.push(player);
        }
    }

    function _currentDay() internal view returns (uint256) {
        return block.timestamp / 1 days;
    }

    // ========================
    // Player Gameplay & Earning
    // ========================

    /**
     * @notice Submit a completed game session score to earn ARENA tokens.
     */
    function submitGameResult(uint256 score) external whenNotPaused nonReentrant {
        require(score > 0, "Score must be greater than 0");
        require(score <= maxScorePerGame, "Score exceeds max allowed per game");

        _registerPlayerIfNeeded(msg.sender);
        PlayerStats storage p = players[msg.sender];

        uint256 today = _currentDay();
        if (p.lastEarnDay < today) {
            p.lastEarnDay = today;
            p.dailyEarned = 0;
        }

        require(p.dailyEarned < dailyRewardCap, "Daily gameplay reward cap reached");

        // Calculate reward with NFT boost multiplier
        uint256 baseReward = score * rewardPerPoint;
        uint256 boostedReward = (baseReward * (10000 + p.boostBps)) / 10000;

        // Enforce daily cap
        uint256 remainingDaily = dailyRewardCap - p.dailyEarned;
        uint256 finalReward = boostedReward > remainingDaily ? remainingDaily : boostedReward;

        p.gamesPlayed += 1;
        if (score > p.highScore) {
            p.highScore = score;
        }
        p.dailyEarned += finalReward;
        p.pendingRewards += finalReward;
        p.totalEarned += finalReward;

        totalGamesPlayed += 1;
        totalRewardsDistributed += finalReward;

        emit GameResultSubmitted(msg.sender, score, finalReward, p.boostBps, block.timestamp);
    }

    /**
     * @notice Daily check-in for streak bonus rewards.
     */
    function dailyCheckIn() external whenNotPaused nonReentrant {
        _registerPlayerIfNeeded(msg.sender);
        PlayerStats storage p = players[msg.sender];

        if (p.lastCheckIn != 0) {
            require(block.timestamp >= p.lastCheckIn + 1 days, "Already checked in today");
            if (block.timestamp <= p.lastCheckIn + 2 days) {
                p.checkInStreak += 1;
            } else {
                p.checkInStreak = 1;
            }
        } else {
            p.checkInStreak = 1;
        }

        p.lastCheckIn = block.timestamp;

        // Streak bonus: +10% per streak day, capped at +100% (10 days)
        uint256 streakBonusPct = p.checkInStreak > 10 ? 100 : (p.checkInStreak - 1) * 10;
        uint256 reward = (dailyCheckInReward * (100 + streakBonusPct)) / 100;

        p.pendingRewards += reward;
        p.totalEarned += reward;
        totalRewardsDistributed += reward;

        emit DailyCheckInClaimed(msg.sender, p.checkInStreak, reward, block.timestamp);
    }

    /**
     * @notice Claim accumulated pending ARENA rewards to the player's wallet.
     */
    function claimRewards() external whenNotPaused nonReentrant {
        PlayerStats storage p = players[msg.sender];
        uint256 amount = p.pendingRewards;
        require(amount > 0, "No pending rewards to claim");

        uint256 poolBalance = rewardToken.balanceOf(address(this));
        require(poolBalance >= amount, "Reward pool insufficient; ask admin to refill");

        p.pendingRewards = 0;
        p.claimedRewards += amount;
        totalRewardsClaimed += amount;

        bool success = rewardToken.transfer(msg.sender, amount);
        require(success, "Token transfer failed");

        emit RewardsClaimed(msg.sender, amount, block.timestamp);
    }

    // ========================
    // Quest System
    // ========================

    function createQuest(
        string calldata title,
        string calldata description,
        QuestType questType,
        uint256 targetValue,
        uint256 rewardAmount
    ) external onlyOwner {
        require(bytes(title).length > 0, "Title required");
        require(targetValue > 0, "Target value must be > 0");
        require(rewardAmount > 0, "Reward amount must be > 0");

        uint256 questId = quests.length;
        quests.push(
            Quest({
                id: questId,
                title: title,
                description: description,
                questType: questType,
                targetValue: targetValue,
                rewardAmount: rewardAmount,
                active: true
            })
        );

        emit QuestCreated(questId, title, rewardAmount);
    }

    function toggleQuest(uint256 questId, bool active) external onlyOwner {
        require(questId < quests.length, "Quest does not exist");
        quests[questId].active = active;
        emit QuestToggled(questId, active);
    }

    function claimQuest(uint256 questId) external whenNotPaused nonReentrant {
        require(questId < quests.length, "Quest does not exist");
        Quest storage q = quests[questId];
        require(q.active, "Quest is not active");
        require(!questClaimed[msg.sender][questId], "Quest already claimed");

        _registerPlayerIfNeeded(msg.sender);
        PlayerStats storage p = players[msg.sender];

        bool eligible = false;
        if (q.questType == QuestType.MIN_SCORE) {
            eligible = p.highScore >= q.targetValue;
        } else if (q.questType == QuestType.GAMES_PLAYED) {
            eligible = p.gamesPlayed >= q.targetValue;
        } else if (q.questType == QuestType.CHECKIN_STREAK) {
            eligible = p.checkInStreak >= q.targetValue;
        } else if (q.questType == QuestType.OWN_NFT) {
            eligible = p.nftsOwned >= q.targetValue;
        }

        require(eligible, "Quest requirements not met");

        questClaimed[msg.sender][questId] = true;
        p.pendingRewards += q.rewardAmount;
        p.totalEarned += q.rewardAmount;
        totalRewardsDistributed += q.rewardAmount;

        emit QuestClaimed(msg.sender, questId, q.rewardAmount);
    }

    // ========================
    // NFT Shop (Token Sink)
    // ========================

    function createShopItem(
        string calldata name,
        string calldata description,
        string calldata icon,
        uint256 price,
        uint256 boostBps,
        string calldata metadataURI
    ) external onlyOwner {
        require(bytes(name).length > 0, "Name required");
        require(price > 0, "Price must be > 0");
        require(boostBps > 0 && boostBps <= 5000, "Boost must be 1..5000 bps");

        uint256 itemId = shopItems.length;
        shopItems.push(
            ShopItem({
                id: itemId,
                name: name,
                description: description,
                icon: icon,
                price: price,
                boostBps: boostBps,
                metadataURI: metadataURI,
                active: true
            })
        );

        emit ShopItemCreated(itemId, name, price, boostBps);
    }

    function toggleShopItem(uint256 itemId, bool active) external onlyOwner {
        require(itemId < shopItems.length, "Item does not exist");
        shopItems[itemId].active = active;
        emit ShopItemToggled(itemId, active);
    }

    /**
     * @notice Purchase an in-game NFT item using ARENA tokens.
     *         Player must approve RewardManager to spend `item.price` ARENA first.
     *         Spent tokens are recycled back into the Reward Pool!
     */
    function buyShopItem(uint256 itemId) external whenNotPaused nonReentrant {
        require(itemId < shopItems.length, "Item does not exist");
        ShopItem storage item = shopItems[itemId];
        require(item.active, "Item is not active");

        _registerPlayerIfNeeded(msg.sender);

        bool paid = rewardToken.transferFrom(msg.sender, address(this), item.price);
        require(paid, "Token payment failed");

        uint256 tokenId = gameItemNFT.mintItem(
            msg.sender,
            item.id,
            item.name,
            item.boostBps,
            item.metadataURI
        );

        PlayerStats storage p = players[msg.sender];
        p.nftsOwned += 1;
        uint256 newBoost = p.boostBps + item.boostBps;
        p.boostBps = newBoost > MAX_BOOST_BPS ? MAX_BOOST_BPS : newBoost;
        totalTokensRecycled += item.price;

        emit ShopItemPurchased(msg.sender, itemId, tokenId, item.price);
    }

    // ========================
    // Admin Management
    // ========================

    /**
     * @notice Fund the reward pool from owner's ARENA balance (requires approval).
     */
    function fundRewardPool(uint256 amount) external onlyOwner {
        require(amount > 0, "Amount must be > 0");
        bool ok = rewardToken.transferFrom(msg.sender, address(this), amount);
        require(ok, "Transfer failed");
        emit RewardPoolFunded(msg.sender, amount);
    }

    /**
     * @notice Mint new ARENA tokens directly into the reward pool (requires MINTER_ROLE on P2EToken).
     */
    function mintToRewardPool(uint256 amount) external onlyOwner {
        require(amount > 0, "Amount must be > 0");
        rewardToken.mint(address(this), amount);
        emit RewardPoolFunded(msg.sender, amount);
    }

    function setRewardConfig(
        uint256 _rewardPerPoint,
        uint256 _dailyRewardCap,
        uint256 _dailyCheckInReward,
        uint256 _maxScorePerGame
    ) external onlyOwner {
        require(_rewardPerPoint > 0, "rewardPerPoint must be > 0");
        require(_dailyRewardCap > 0, "dailyRewardCap must be > 0");
        require(_maxScorePerGame > 0, "maxScorePerGame must be > 0");

        rewardPerPoint = _rewardPerPoint;
        dailyRewardCap = _dailyRewardCap;
        dailyCheckInReward = _dailyCheckInReward;
        maxScorePerGame = _maxScorePerGame;

        emit RewardConfigUpdated(
            _rewardPerPoint,
            _dailyRewardCap,
            _dailyCheckInReward,
            _maxScorePerGame
        );
    }

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    // ========================
    // View Functions for Web3.js Frontend
    // ========================

    function getRewardPoolBalance() external view returns (uint256) {
        return rewardToken.balanceOf(address(this));
    }

    function getPlayerStats(address player) external view returns (PlayerStats memory) {
        return players[player];
    }

    function getAllQuests() external view returns (Quest[] memory) {
        return quests;
    }

    function getPlayerQuestStatuses(address player) external view returns (bool[] memory) {
        bool[] memory statuses = new bool[](quests.length);
        for (uint256 i = 0; i < quests.length; i++) {
            statuses[i] = questClaimed[player][i];
        }
        return statuses;
    }

    function getAllShopItems() external view returns (ShopItem[] memory) {
        return shopItems;
    }

    function getLeaderboard() external view returns (LeaderboardEntry[] memory) {
        uint256 len = playerList.length;
        LeaderboardEntry[] memory entries = new LeaderboardEntry[](len);
        for (uint256 i = 0; i < len; i++) {
            address addr = playerList[i];
            PlayerStats storage p = players[addr];
            entries[i] = LeaderboardEntry({
                player: addr,
                highScore: p.highScore,
                totalEarned: p.totalEarned,
                gamesPlayed: p.gamesPlayed,
                boostBps: p.boostBps
            });
        }
        return entries;
    }

    function getPlatformStats()
        external
        view
        returns (
            uint256 _totalPlayers,
            uint256 _totalGamesPlayed,
            uint256 _totalRewardsDistributed,
            uint256 _totalRewardsClaimed,
            uint256 _totalTokensRecycled,
            uint256 _poolBalance,
            bool _isPaused
        )
    {
        return (
            playerList.length,
            totalGamesPlayed,
            totalRewardsDistributed,
            totalRewardsClaimed,
            totalTokensRecycled,
            rewardToken.balanceOf(address(this)),
            paused()
        );
    }
}
