// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script, console2} from "forge-std/Script.sol";
import {OrynReportRegistry} from "../src/OrynReportRegistry.sol";

/// forge script script/Deploy.s.sol --rpc-url $ARBITRUM_SEPOLIA_RPC --broadcast
contract Deploy is Script {
    function run() external returns (OrynReportRegistry registry) {
        uint256 key = vm.envUint("DEPLOYER_PRIVATE_KEY");
        vm.startBroadcast(key);
        registry = new OrynReportRegistry();
        vm.stopBroadcast();
        console2.log("OrynReportRegistry", address(registry));
    }
}
