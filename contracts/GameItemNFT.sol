// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";

/**
 * @title GameItemNFT
 * @notice ERC-721 in-game items that players can purchase using ARENA tokens to boost P2E rewards.
 */
contract GameItemNFT is ERC721, ERC721URIStorage, AccessControl {
    bytes32 public constant MINTER_ROLE = keccak256("MINTER_ROLE");

    uint256 private _nextTokenId = 1;

    struct ItemMetadata {
        uint256 shopItemId;
        string name;
        uint256 boostBps; // Reward boost in basis points (e.g., 1000 = +10%)
        uint256 mintedAt;
    }

    mapping(uint256 => ItemMetadata) public itemDetails;
    mapping(address => uint256[]) private _ownedTokens;

    event ItemMinted(
        address indexed player,
        uint256 indexed tokenId,
        uint256 indexed shopItemId,
        string name,
        uint256 boostBps
    );

    constructor(address initialAdmin) ERC721("Arena Relic", "RELIC") {
        _grantRole(DEFAULT_ADMIN_ROLE, initialAdmin);
        _grantRole(MINTER_ROLE, initialAdmin);
    }

    function mintItem(
        address player,
        uint256 shopItemId,
        string calldata name,
        uint256 boostBps,
        string calldata uri
    ) external onlyRole(MINTER_ROLE) returns (uint256) {
        uint256 tokenId = _nextTokenId++;
        _safeMint(player, tokenId);
        _setTokenURI(tokenId, uri);

        itemDetails[tokenId] = ItemMetadata({
            shopItemId: shopItemId,
            name: name,
            boostBps: boostBps,
            mintedAt: block.timestamp
        });

        _ownedTokens[player].push(tokenId);

        emit ItemMinted(player, tokenId, shopItemId, name, boostBps);
        return tokenId;
    }

    function getPlayerTokens(address player) external view returns (uint256[] memory) {
        return _ownedTokens[player];
    }

    // Required overrides for Solidity multiple inheritance
    function tokenURI(uint256 tokenId)
        public
        view
        override(ERC721, ERC721URIStorage)
        returns (string memory)
    {
        return super.tokenURI(tokenId);
    }

    function supportsInterface(bytes4 interfaceId)
        public
        view
        override(ERC721, ERC721URIStorage, AccessControl)
        returns (bool)
    {
        return super.supportsInterface(interfaceId);
    }
}
