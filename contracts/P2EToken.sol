// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Burnable.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";

/**
 * @title P2EToken (ArenaGold - ARENA)
 * @notice ERC-20 reward token for the Play-to-Earn Game Platform.
 * @dev Uses OpenZeppelin ERC20, ERC20Burnable, and AccessControl with a hard max supply cap.
 */
contract P2EToken is ERC20, ERC20Burnable, AccessControl {
    bytes32 public constant MINTER_ROLE = keccak256("MINTER_ROLE");
    uint256 public constant MAX_SUPPLY = 10_000_000 * 10 ** 18; // 10,000,000 ARENA

    error MaxSupplyExceeded(uint256 requested, uint256 available);

    constructor(address initialAdmin) ERC20("ArenaGold", "ARENA") {
        _grantRole(DEFAULT_ADMIN_ROLE, initialAdmin);
        _grantRole(MINTER_ROLE, initialAdmin);

        // Initial treasury allocation: 1,000,000 ARENA
        _mint(initialAdmin, 1_000_000 * 10 ** 18);
    }

    /**
     * @notice Mint new tokens to a recipient (only callable by MINTER_ROLE).
     */
    function mint(address to, uint256 amount) external onlyRole(MINTER_ROLE) {
        if (totalSupply() + amount > MAX_SUPPLY) {
            revert MaxSupplyExceeded(amount, MAX_SUPPLY - totalSupply());
        }
        _mint(to, amount);
    }
}
