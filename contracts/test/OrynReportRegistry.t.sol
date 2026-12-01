// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {OrynReportRegistry} from "../src/OrynReportRegistry.sol";

contract OrynReportRegistryTest is Test {
    OrynReportRegistry internal registry;
    bytes32 internal constant REPORT = keccak256("task-42-report");
    bytes32 internal constant RULE = keccak256("completed equals true");

    event ReportAnchored(
        bytes32 indexed reportHash,
        bytes32 indexed ruleHash,
        address indexed attester,
        OrynReportRegistry.Verdict verdict,
        uint16 beforePassed,
        uint16 beforeTotal,
        uint16 afterPassed,
        uint16 afterTotal
    );

    function setUp() public {
        registry = new OrynReportRegistry();
    }

    function test_AnchorTask42Regression() public {
        vm.warp(1_765_000_000);
        vm.expectEmit(true, true, true, true);
        emit ReportAnchored(REPORT, RULE, address(this), OrynReportRegistry.Verdict.RegressionDetected, 2, 2, 1, 2);
        registry.anchor(REPORT, RULE, OrynReportRegistry.Verdict.RegressionDetected, 2, 2, 1, 2);

        OrynReportRegistry.Receipt memory r = registry.receiptOf(REPORT);
        assertEq(r.ruleHash, RULE);
        assertEq(r.attester, address(this));
        assertEq(r.anchoredAt, 1_765_000_000);
        assertEq(uint8(r.verdict), uint8(OrynReportRegistry.Verdict.RegressionDetected));
        assertEq(r.beforePassed, 2);
        assertEq(r.afterPassed, 1);
        assertTrue(registry.isAnchored(REPORT));
        assertEq(registry.totalReceipts(), 1);
    }

    function test_DeriveAllVerdicts() public view {
        assertEq(uint8(registry.deriveVerdict(2, 2, 2, 2)), uint8(OrynReportRegistry.Verdict.ExpectationPreserved));
        assertEq(uint8(registry.deriveVerdict(2, 2, 1, 2)), uint8(OrynReportRegistry.Verdict.RegressionDetected));
        assertEq(uint8(registry.deriveVerdict(1, 2, 2, 2)), uint8(OrynReportRegistry.Verdict.IssueResolved));
        assertEq(uint8(registry.deriveVerdict(0, 2, 1, 2)), uint8(OrynReportRegistry.Verdict.FailsInBothVersions));
        assertEq(uint8(registry.deriveVerdict(0, 0, 1, 2)), uint8(OrynReportRegistry.Verdict.Inconclusive));
        assertEq(uint8(registry.deriveVerdict(1, 1, 0, 0)), uint8(OrynReportRegistry.Verdict.Inconclusive));
    }

    function test_RevertWhen_AlreadyAnchored() public {
        registry.anchor(REPORT, RULE, OrynReportRegistry.Verdict.RegressionDetected, 2, 2, 1, 2);
        vm.prank(address(0xBEEF));
        vm.expectRevert(abi.encodeWithSelector(OrynReportRegistry.AlreadyAnchored.selector, REPORT));
        registry.anchor(REPORT, RULE, OrynReportRegistry.Verdict.RegressionDetected, 2, 2, 1, 2);
    }

    function test_RevertWhen_VerdictDisagreesWithCounts() public {
        vm.expectRevert(
            abi.encodeWithSelector(
                OrynReportRegistry.VerdictMismatch.selector,
                OrynReportRegistry.Verdict.RegressionDetected,
                OrynReportRegistry.Verdict.ExpectationPreserved
            )
        );
        registry.anchor(REPORT, RULE, OrynReportRegistry.Verdict.ExpectationPreserved, 2, 2, 1, 2);
    }

    function test_RevertWhen_ZeroHash() public {
        vm.expectRevert(OrynReportRegistry.ZeroHash.selector);
        registry.anchor(bytes32(0), RULE, OrynReportRegistry.Verdict.Inconclusive, 0, 0, 0, 0);
        vm.expectRevert(OrynReportRegistry.ZeroHash.selector);
        registry.anchor(REPORT, bytes32(0), OrynReportRegistry.Verdict.Inconclusive, 0, 0, 0, 0);
    }

    function test_RevertWhen_PassedExceedsTotal() public {
        vm.expectRevert(OrynReportRegistry.InvalidCounts.selector);
        registry.anchor(REPORT, RULE, OrynReportRegistry.Verdict.ExpectationPreserved, 3, 2, 2, 2);
    }

    function test_RevertWhen_TooManyItems() public {
        vm.expectRevert(OrynReportRegistry.TooManyItems.selector);
        registry.anchor(REPORT, RULE, OrynReportRegistry.Verdict.ExpectationPreserved, 501, 501, 1, 1);
    }

    function test_RevertWhen_InvalidEnumValue() public {
        bytes memory data = abi.encodeWithSelector(
            OrynReportRegistry.anchor.selector, REPORT, RULE, uint8(7), uint16(1), uint16(1), uint16(1), uint16(1)
        );
        (bool ok,) = address(registry).call(data);
        assertFalse(ok);
    }

    /// Calldata layout used by the Python server (oryn/anchor.py) must hit this function.
    function test_ServerSelectorMatches() public pure {
        assertEq(
            OrynReportRegistry.anchor.selector,
            bytes4(keccak256("anchor(bytes32,bytes32,uint8,uint16,uint16,uint16,uint16)"))
        );
    }

    function testFuzz_VerdictConsistency(uint16 bp, uint16 bt, uint16 ap, uint16 at_, bytes32 h) public {
        vm.assume(h != bytes32(0));
        bt = uint16(bound(bt, 0, 500));
        at_ = uint16(bound(at_, 0, 500));
        bp = uint16(bound(bp, 0, bt));
        ap = uint16(bound(ap, 0, at_));
        OrynReportRegistry.Verdict v = registry.deriveVerdict(bp, bt, ap, at_);
        registry.anchor(h, RULE, v, bp, bt, ap, at_);
        assertTrue(registry.isAnchored(h));
        assertEq(uint8(registry.receiptOf(h).verdict), uint8(v));
    }
}
