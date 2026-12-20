// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title SupplyChain
 * @notice Tamper-evident registry for agricultural produce batches and their
 *         journey through the supply chain (farmer -> collection centre ->
 *         transporter -> warehouse -> distributor -> retailer).
 *
 * Design notes
 * ------------
 * - Detailed business documents live in MongoDB. The chain stores a compact,
 *   append-only event record plus a keccak256 "recordHash" of the off-chain
 *   data. The backend can therefore prove that a database row has not been
 *   altered by recomputing the hash and comparing it with the chain.
 * - Each event also stores the hash of the previous event (prevHash), forming
 *   a hash chain per produce batch. Removing or editing any earlier event
 *   breaks the chain.
 * - Only addresses that have been granted the RECORDER role can write. The
 *   backend relayer performs writes after it has enforced the application
 *   level role permissions (e.g. only a warehouse may post a STORED event).
 *   The actual responsible participant is stored in `actor`.
 * - Nothing is ever overwritten: every call appends a new event.
 */
contract SupplyChain {
    struct Batch {
        string produceId;
        address producer;
        address currentOwner;
        uint256 registeredAt;
        uint256 eventCount;
        bytes32 lastHash;
        bool exists;
    }

    struct ChainEvent {
        string produceId;
        string stage;
        string eventType;
        uint256 quantityGrams;
        string location;
        address actor;
        address newOwner;
        bytes32 recordHash;
        bytes32 prevHash;
        uint256 timestamp;
        uint256 blockNumber;
    }

    address public contractOwner;
    uint256 public totalBatches;
    uint256 public totalEvents;

    mapping(address => bool) public recorders;
    mapping(bytes32 => Batch) private _batches;
    mapping(bytes32 => ChainEvent[]) private _history;

    event RecorderUpdated(address indexed account, bool allowed);
    event BatchRegistered(
        string produceId,
        address indexed producer,
        uint256 quantityGrams,
        bytes32 recordHash,
        uint256 timestamp
    );
    event StageRecorded(
        string produceId,
        uint256 indexed index,
        string stage,
        string eventType,
        uint256 quantityGrams,
        address indexed actor,
        bytes32 recordHash,
        uint256 timestamp
    );
    event OwnershipTransferred(string produceId, address indexed from, address indexed to);

    error NotContractOwner();
    error NotRecorder();
    error BatchAlreadyExists(string produceId);
    error BatchNotFound(string produceId);
    error InvalidRecordHash();
    error InvalidOwner();
    error InvalidProduceId();

    modifier onlyContractOwner() {
        if (msg.sender != contractOwner) revert NotContractOwner();
        _;
    }

    modifier onlyRecorder() {
        if (!recorders[msg.sender]) revert NotRecorder();
        _;
    }

    constructor() {
        contractOwner = msg.sender;
        recorders[msg.sender] = true;
        emit RecorderUpdated(msg.sender, true);
    }

    /* ------------------------------------------------------------------ */
    /* Access control                                                      */
    /* ------------------------------------------------------------------ */

    function grantRecorder(address account) external onlyContractOwner {
        if (account == address(0)) revert InvalidOwner();
        recorders[account] = true;
        emit RecorderUpdated(account, true);
    }

    function revokeRecorder(address account) external onlyContractOwner {
        recorders[account] = false;
        emit RecorderUpdated(account, false);
    }

    function transferContractOwnership(address newOwner) external onlyContractOwner {
        if (newOwner == address(0)) revert InvalidOwner();
        contractOwner = newOwner;
    }

    /* ------------------------------------------------------------------ */
    /* Batch lifecycle                                                     */
    /* ------------------------------------------------------------------ */

    /**
     * @notice Registers a new produce batch and appends its genesis event.
     * @param produceId Human readable public produce id (e.g. AGRI-2026-8F3K2A)
     * @param quantityGrams Initial quantity expressed in grams (no floats on chain)
     * @param location Farm location
     * @param actor Wallet of the farmer (may be the relayer if no wallet linked)
     * @param initialOwner Wallet that owns the batch (usually the farmer)
     * @param recordHash keccak256 hash of the off-chain registration document
     */
    function registerBatch(
        string calldata produceId,
        uint256 quantityGrams,
        string calldata location,
        address actor,
        address initialOwner,
        bytes32 recordHash
    ) external onlyRecorder returns (uint256 index) {
        if (bytes(produceId).length == 0) revert InvalidProduceId();
        if (recordHash == bytes32(0)) revert InvalidRecordHash();
        if (initialOwner == address(0)) revert InvalidOwner();

        bytes32 key = keccak256(bytes(produceId));
        if (_batches[key].exists) revert BatchAlreadyExists(produceId);

        Batch storage batch = _batches[key];
        batch.produceId = produceId;
        batch.producer = initialOwner;
        batch.currentOwner = initialOwner;
        batch.registeredAt = block.timestamp;
        batch.eventCount = 1;
        batch.lastHash = recordHash;
        batch.exists = true;

        index = _append(
            key,
            produceId,
            "REGISTERED",
            "REGISTERED",
            quantityGrams,
            location,
            actor,
            initialOwner,
            recordHash,
            bytes32(0)
        );

        totalBatches += 1;
        emit BatchRegistered(produceId, initialOwner, quantityGrams, recordHash, block.timestamp);
    }

    /**
     * @notice Appends a new, immutable supply-chain event to a batch.
     * @param newOwner Optional new owner (address(0) when ownership does not change)
     */
    function recordEvent(
        string calldata produceId,
        string calldata stage,
        string calldata eventType,
        uint256 quantityGrams,
        string calldata location,
        address actor,
        address newOwner,
        bytes32 recordHash
    ) external onlyRecorder returns (uint256 index) {
        if (recordHash == bytes32(0)) revert InvalidRecordHash();
        bytes32 key = keccak256(bytes(produceId));
        Batch storage batch = _batches[key];
        if (!batch.exists) revert BatchNotFound(produceId);

        bytes32 prevHash = batch.lastHash;
        index = _append(
            key,
            produceId,
            stage,
            eventType,
            quantityGrams,
            location,
            actor,
            newOwner,
            recordHash,
            prevHash
        );

        batch.lastHash = recordHash;
        batch.eventCount += 1;
        if (newOwner != address(0) && newOwner != batch.currentOwner) {
            address previous = batch.currentOwner;
            batch.currentOwner = newOwner;
            emit OwnershipTransferred(produceId, previous, newOwner);
        }

        emit StageRecorded(
            produceId,
            index,
            stage,
            eventType,
            quantityGrams,
            actor,
            recordHash,
            block.timestamp
        );
    }

    function _append(
        bytes32 key,
        string memory produceId,
        string memory stage,
        string memory eventType,
        uint256 quantityGrams,
        string memory location,
        address actor,
        address newOwner,
        bytes32 recordHash,
        bytes32 prevHash
    ) private returns (uint256 index) {
        index = _history[key].length;
        _history[key].push(
            ChainEvent({
                produceId: produceId,
                stage: stage,
                eventType: eventType,
                quantityGrams: quantityGrams,
                location: location,
                actor: actor,
                newOwner: newOwner,
                recordHash: recordHash,
                prevHash: prevHash,
                timestamp: block.timestamp,
                blockNumber: block.number
            })
        );
        totalEvents += 1;
    }

    /* ------------------------------------------------------------------ */
    /* Read helpers                                                        */
    /* ------------------------------------------------------------------ */

    function isRegistered(string calldata produceId) external view returns (bool) {
        return _batches[keccak256(bytes(produceId))].exists;
    }

    function getBatch(string calldata produceId) external view returns (Batch memory) {
        bytes32 key = keccak256(bytes(produceId));
        if (!_batches[key].exists) revert BatchNotFound(produceId);
        return _batches[key];
    }

    function getEventCount(string calldata produceId) external view returns (uint256) {
        return _history[keccak256(bytes(produceId))].length;
    }

    function getEvent(string calldata produceId, uint256 index)
        external
        view
        returns (ChainEvent memory)
    {
        bytes32 key = keccak256(bytes(produceId));
        if (index >= _history[key].length) revert BatchNotFound(produceId);
        return _history[key][index];
    }

    function getHistory(string calldata produceId)
        external
        view
        returns (ChainEvent[] memory)
    {
        return _history[keccak256(bytes(produceId))];
    }

    /// @notice Checks a single stored hash against the expected hash.
    function verifyRecord(string calldata produceId, uint256 index, bytes32 expectedHash)
        external
        view
        returns (bool)
    {
        bytes32 key = keccak256(bytes(produceId));
        if (index >= _history[key].length) return false;
        return _history[key][index].recordHash == expectedHash;
    }

    /// @notice Verifies the internal hash chain of a batch (tamper detection).
    function verifyChain(string calldata produceId) external view returns (bool) {
        bytes32 key = keccak256(bytes(produceId));
        ChainEvent[] storage events = _history[key];
        if (events.length == 0) return false;
        bytes32 previous = bytes32(0);
        for (uint256 i = 0; i < events.length; i++) {
            if (events[i].recordHash == bytes32(0)) return false;
            if (events[i].prevHash != previous) return false;
            previous = events[i].recordHash;
        }
        return previous == _batches[key].lastHash;
    }
}
