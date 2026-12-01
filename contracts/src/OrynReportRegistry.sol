// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title OrynReportRegistry
/// @notice Append-only public log of Oryn run receipts.
/// @dev A receipt proves that a specific Oryn report (identified by the SHA-256 of its
///      canonical JSON) existed at a point in time, together with its verdict and counts.
///      Only hashes and four counts are stored: snapshot values, field names and the
///      expectation text never go on-chain. There is no owner, no upgrade path and no
///      way to edit or delete a receipt.
contract OrynReportRegistry {
    /// @notice Mirrors the Oryn evaluator verdicts, in this order.
    enum Verdict {
        RegressionDetected, // Pass -> Fail
        IssueResolved, // Fail -> Pass
        ExpectationPreserved, // Pass -> Pass
        FailsInBothVersions, // Fail -> Fail
        Inconclusive // at least one side has no data
    }

    struct Receipt {
        bytes32 ruleHash;
        address attester;
        uint64 anchoredAt;
        Verdict verdict;
        uint16 beforePassed;
        uint16 beforeTotal;
        uint16 afterPassed;
        uint16 afterTotal;
    }

    /// @notice Oryn accepts at most 500 items per side.
    uint16 public constant MAX_ITEMS = 500;

    /// @notice Number of receipts anchored so far.
    uint256 public totalReceipts;

    mapping(bytes32 reportHash => Receipt) private _receipts;

    event ReportAnchored(
        bytes32 indexed reportHash,
        bytes32 indexed ruleHash,
        address indexed attester,
        Verdict verdict,
        uint16 beforePassed,
        uint16 beforeTotal,
        uint16 afterPassed,
        uint16 afterTotal
    );

    error ZeroHash();
    error InvalidCounts();
    error TooManyItems();
    error VerdictMismatch(Verdict expected, Verdict given);
    error AlreadyAnchored(bytes32 reportHash);

    /// @notice Anchor one run receipt. Anyone may anchor; the caller is recorded as attester.
    /// @dev The verdict must agree with the counts, using the same rules as the evaluator.
    function anchor(
        bytes32 reportHash,
        bytes32 ruleHash,
        Verdict verdict,
        uint16 beforePassed,
        uint16 beforeTotal,
        uint16 afterPassed,
        uint16 afterTotal
    ) external {
        if (reportHash == bytes32(0) || ruleHash == bytes32(0)) revert ZeroHash();
        if (beforePassed > beforeTotal || afterPassed > afterTotal) revert InvalidCounts();
        if (beforeTotal > MAX_ITEMS || afterTotal > MAX_ITEMS) revert TooManyItems();
        Verdict derived = deriveVerdict(beforePassed, beforeTotal, afterPassed, afterTotal);
        if (derived != verdict) revert VerdictMismatch(derived, verdict);
        if (_receipts[reportHash].anchoredAt != 0) revert AlreadyAnchored(reportHash);

        _receipts[reportHash] = Receipt({
            ruleHash: ruleHash,
            attester: msg.sender,
            anchoredAt: uint64(block.timestamp),
            verdict: verdict,
            beforePassed: beforePassed,
            beforeTotal: beforeTotal,
            afterPassed: afterPassed,
            afterTotal: afterTotal
        });
        unchecked {
            ++totalReceipts;
        }
        emit ReportAnchored(
            reportHash, ruleHash, msg.sender, verdict, beforePassed, beforeTotal, afterPassed, afterTotal
        );
    }

    /// @notice Same two-sided verdict the off-chain evaluator computes.
    function deriveVerdict(uint16 beforePassed, uint16 beforeTotal, uint16 afterPassed, uint16 afterTotal)
        public
        pure
        returns (Verdict)
    {
        if (beforeTotal == 0 || afterTotal == 0) return Verdict.Inconclusive;
        bool beforePass = beforePassed == beforeTotal;
        bool afterPass = afterPassed == afterTotal;
        if (beforePass && afterPass) return Verdict.ExpectationPreserved;
        if (beforePass) return Verdict.RegressionDetected;
        if (afterPass) return Verdict.IssueResolved;
        return Verdict.FailsInBothVersions;
    }

    /// @notice Receipt for a report hash. `anchoredAt == 0` means not anchored.
    function receiptOf(bytes32 reportHash) external view returns (Receipt memory) {
        return _receipts[reportHash];
    }

    function isAnchored(bytes32 reportHash) external view returns (bool) {
        return _receipts[reportHash].anchoredAt != 0;
    }
}
