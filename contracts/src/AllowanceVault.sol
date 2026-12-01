// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IQorePQC} from "./interfaces/IQorePQC.sol";

/// @title  AllowanceVault
/// @notice Pocket money the chain enforces. An owner puts QOR into an allowance for a spender, with a
///         rule: so much per day, week or month, optionally at most so much per payment, optionally
///         only to named people. The spender pays from it themselves; the vault refuses anything the
///         rule does not allow. The owner can top it up, change the rule, freeze it or close it.
///
///         Every spend and every change is a text the spender or owner signed in QoreX
///         (QoreSign message-signing v1). The vault rebuilds that text itself, reads the signer's
///         ML-DSA-87 key with pqcKeyStatus (0x…0a02, proof of possession required) and checks the
///         signature with pqcVerify (0x…0a01). A stolen secp256k1 key moves nothing.
///
///         Money arrives as hybrid-signed QoreX transfers to this contract's address. The relayer
///         that reports them can credit an allowance only with QOR the vault really holds and has
///         not given to any allowance yet, and each transfer only once. No owner, no upgrade path.
contract AllowanceVault {
    IQorePQC internal constant PQC_VERIFY = IQorePQC(0x0000000000000000000000000000000000000a01);
    IQorePQC internal constant PQC_STATUS = IQorePQC(0x0000000000000000000000000000000000000a02);
    string internal constant MSG_DOMAIN = "qorechain-msg-v1|";
    uint8 internal constant ML_DSA_87 = 1;
    /// @dev 1 uqor, the smallest native amount, in the EVM lane's 18 decimals.
    uint256 internal constant UQOR = 1e12;
    uint256 public constant MAX_REQUEST_LIFETIME = 1 hours;
    uint256 public constant MAX_RECIPIENTS = 3;

    enum Period {
        Day,
        Week,
        Month
    }

    /// @notice Why a request is refused. `None` means accepted.
    enum Refusal {
        None, //                0
        Expired, //             1 past its signed "valid until"
        TooLong, //             2 valid for more than an hour
        NonceUsed, //           3 this exact request was already used
        NoAllowance, //         4 no such allowance, or it is closed
        NoKey, //               5 the signer has no ML-DSA-87 key on chain
        KeyNotProven, //        6 the key was registered without proof of possession
        BadSignature, //        7 pqcVerify says no: the text changed, or another key signed
        Frozen, //              8 the owner froze the allowance
        OverLimit, //           9 more than is left of this period's limit
        OverPaymentCap, //     10 more than the rule allows in one payment
        RecipientNotAllowed, //11 the rule names who may be paid, and this is not one of them
        NotEnoughFunds, //     12 the allowance holds less than this
        BadAmount, //          13 zero, or finer than 1 uqor
        BadRule, //            14 the rule makes no sense (no limit, payment cap above the limit…)
        FundAlreadyUsed, //    15 this transfer already funded an allowance
        NotFunded //           16 the vault has not received that much unallocated QOR
    }

    struct Allowance {
        address owner;
        address spender;
        uint128 limit; //          per period, in wei
        uint128 perPayment; //     0 = no cap per payment
        Period period;
        bool frozen;
        bool closed;
        uint40 start; //           when the current rule began; periods count from here
        uint40 periodIndex; //     which period spentThisPeriod belongs to
        uint128 spentThisPeriod;
        uint128 held; //           what the allowance still holds
        uint128 totalPaid;
        uint32 payments;
    }

    struct Payment {
        address to;
        uint128 amount;
        uint40 at;
    }

    struct OpenRequest {
        address owner;
        address spender;
        uint128 limit;
        uint128 perPayment;
        Period period;
        address[] recipients; // empty = anyone
        bytes32 nonce;
        uint64 expiry;
    }

    struct ChangeRequest {
        uint256 id;
        uint128 limit;
        uint128 perPayment;
        Period period;
        address[] recipients;
        bool frozen;
        bytes32 nonce;
        uint64 expiry;
    }

    struct CloseRequest {
        uint256 id;
        bytes32 nonce;
        uint64 expiry;
    }

    struct PayRequest {
        uint256 id;
        address to;
        uint128 amount;
        bytes32 nonce;
        uint64 expiry;
    }

    address public immutable attester;
    string public chainId;

    uint256 public count;
    uint256 public totalHeld;
    mapping(uint256 id => Allowance) internal _allowances;
    mapping(uint256 id => address[]) internal _recipients;
    mapping(uint256 id => Payment[]) internal _payments;
    mapping(address owner => uint256[]) internal _byOwner;
    mapping(address spender => uint256[]) internal _bySpender;
    mapping(bytes32 nonce => bool) public nonceUsed;
    mapping(bytes32 fundTx => bool) public fundUsed;

    event Opened(uint256 indexed id, address indexed owner, address indexed spender, uint128 limit, Period period, uint128 funded);
    event ToppedUp(uint256 indexed id, uint128 amount, bytes32 fundTx);
    event Changed(uint256 indexed id, uint128 limit, uint128 perPayment, Period period, bool frozen);
    event Paid(uint256 indexed id, address indexed to, uint128 amount, bytes32 nonce);
    event Closed(uint256 indexed id, uint128 returned);

    error NotAttester();
    error Refused(Refusal reason);
    error TransferFailed();

    constructor(address attester_, string memory chainId_) {
        attester = attester_;
        chainId = chainId_;
    }

    modifier onlyAttester() {
        if (msg.sender != attester) revert NotAttester();
        _;
    }

    // ================================================================ the texts people sign

    function openMessage(OpenRequest calldata r) public view returns (string memory) {
        return string.concat(
            "Allowance\n\n",
            "I give ", _hex(r.spender), " an allowance of ",
            _rule(r.limit, r.perPayment, r.period, r.recipients), "\n",
            "I can change, freeze or close it at any time.\n\n",
            _footer("From", r.owner, "Request", r.nonce, r.expiry)
        );
    }

    function changeMessage(ChangeRequest calldata c) public view returns (string memory) {
        Allowance storage a = _allowances[c.id];
        return string.concat(
            "Allowance #", _dec(c.id), ": new rule\n\n",
            _hex(a.spender), " may spend ", _rule(c.limit, c.perPayment, c.period, c.recipients),
            c.frozen ? "\nIt is frozen: nothing can be spent until I unfreeze it." : "", "\n\n",
            _footer("From", a.owner, "Request", c.nonce, c.expiry)
        );
    }

    function closeMessage(CloseRequest calldata c) public view returns (string memory) {
        Allowance storage a = _allowances[c.id];
        return string.concat(
            "Allowance #", _dec(c.id), ": close\n\n",
            "Close this allowance and return everything left in it to me.\n\n",
            _footer("From", a.owner, "Request", c.nonce, c.expiry)
        );
    }

    function payMessage(PayRequest calldata p) public view returns (string memory) {
        Allowance storage a = _allowances[p.id];
        return string.concat(
            "Allowance #", _dec(p.id), ": payment\n\n",
            "Pay ", _qor(p.amount), " QOR to ", _hex(p.to), " from the allowance ", _hex(a.owner), " gives me.\n\n",
            _footer("From", a.spender, "Payment", p.nonce, p.expiry)
        );
    }

    // ================================================================ dry runs (free eth_call)

    function checkOpen(OpenRequest calldata r, bytes calldata signature) public view returns (Refusal) {
        Refusal t = _timing(r.nonce, r.expiry);
        if (t != Refusal.None) return t;
        if (r.spender == address(0) || !_ruleOk(r.limit, r.perPayment, r.recipients)) return Refusal.BadRule;
        return _signedBy(r.owner, signature, openMessage(r));
    }

    function checkChange(ChangeRequest calldata c, bytes calldata signature) public view returns (Refusal) {
        Refusal t = _timing(c.nonce, c.expiry);
        if (t != Refusal.None) return t;
        Allowance storage a = _allowances[c.id];
        if (a.owner == address(0) || a.closed) return Refusal.NoAllowance;
        if (!_ruleOk(c.limit, c.perPayment, c.recipients)) return Refusal.BadRule;
        return _signedBy(a.owner, signature, changeMessage(c));
    }

    function checkClose(CloseRequest calldata c, bytes calldata signature) public view returns (Refusal) {
        Refusal t = _timing(c.nonce, c.expiry);
        if (t != Refusal.None) return t;
        Allowance storage a = _allowances[c.id];
        if (a.owner == address(0) || a.closed) return Refusal.NoAllowance;
        return _signedBy(a.owner, signature, closeMessage(c));
    }

    /// @notice Everything `pay` checks, without paying.
    function checkPay(PayRequest calldata p, bytes calldata signature) public view returns (Refusal) {
        Refusal t = _timing(p.nonce, p.expiry);
        if (t != Refusal.None) return t;
        Allowance storage a = _allowances[p.id];
        if (a.owner == address(0) || a.closed) return Refusal.NoAllowance;
        if (p.amount == 0 || p.amount % UQOR != 0 || p.to == address(0)) return Refusal.BadAmount;
        Refusal s = _signedBy(a.spender, signature, payMessage(p));
        if (s != Refusal.None) return s;
        return _ruleAllows(p.id, p.to, p.amount);
    }

    /// @notice Only the spending rule, for the page to warn before anyone signs.
    function ruleAllows(uint256 id, address to, uint128 amount) external view returns (Refusal) {
        Allowance storage a = _allowances[id];
        if (a.owner == address(0) || a.closed) return Refusal.NoAllowance;
        if (amount == 0 || amount % UQOR != 0) return Refusal.BadAmount;
        return _ruleAllows(id, to, amount);
    }

    // ================================================================ writes (relayed)

    function open(OpenRequest calldata r, bytes calldata signature, uint128 credit, bytes32 fundTx)
        external
        onlyAttester
        returns (uint256 id)
    {
        Refusal why = checkOpen(r, signature);
        if (why == Refusal.None) why = _creditable(credit, fundTx);
        if (why != Refusal.None) revert Refused(why);
        nonceUsed[r.nonce] = true;
        fundUsed[fundTx] = true;
        id = ++count;
        Allowance storage a = _allowances[id];
        a.owner = r.owner;
        a.spender = r.spender;
        _setRule(id, r.limit, r.perPayment, r.period, r.recipients);
        a.held = credit;
        totalHeld += credit;
        _byOwner[r.owner].push(id);
        _bySpender[r.spender].push(id);
        emit Opened(id, r.owner, r.spender, r.limit, r.period, credit);
    }

    /// @notice Anyone may add money; the relayer reports the transfer that brought it.
    function topUp(uint256 id, uint128 credit, bytes32 fundTx) external onlyAttester {
        Allowance storage a = _allowances[id];
        Refusal why = a.owner == address(0) || a.closed ? Refusal.NoAllowance : _creditable(credit, fundTx);
        if (why != Refusal.None) revert Refused(why);
        fundUsed[fundTx] = true;
        a.held += credit;
        totalHeld += credit;
        emit ToppedUp(id, credit, fundTx);
    }

    function change(ChangeRequest calldata c, bytes calldata signature) external onlyAttester {
        Refusal why = checkChange(c, signature);
        if (why != Refusal.None) revert Refused(why);
        nonceUsed[c.nonce] = true;
        _setRule(c.id, c.limit, c.perPayment, c.period, c.recipients);
        _allowances[c.id].frozen = c.frozen;
        emit Changed(c.id, c.limit, c.perPayment, c.period, c.frozen);
    }

    function close(CloseRequest calldata c, bytes calldata signature) external onlyAttester {
        Refusal why = checkClose(c, signature);
        if (why != Refusal.None) revert Refused(why);
        nonceUsed[c.nonce] = true;
        Allowance storage a = _allowances[c.id];
        uint128 back = a.held;
        a.closed = true;
        a.held = 0;
        totalHeld -= back;
        emit Closed(c.id, back);
        _send(a.owner, back);
    }

    function pay(PayRequest calldata p, bytes calldata signature) external onlyAttester {
        Refusal why = checkPay(p, signature);
        if (why != Refusal.None) revert Refused(why);
        nonceUsed[p.nonce] = true;
        Allowance storage a = _allowances[p.id];
        uint40 idx = _currentPeriod(a);
        if (idx != a.periodIndex) {
            a.periodIndex = idx;
            a.spentThisPeriod = 0;
        }
        a.spentThisPeriod += p.amount;
        a.held -= p.amount;
        a.totalPaid += p.amount;
        a.payments += 1;
        totalHeld -= p.amount;
        _payments[p.id].push(Payment(p.to, p.amount, uint40(block.timestamp)));
        emit Paid(p.id, p.to, p.amount, p.nonce);
        _send(p.to, p.amount);
    }

    // ================================================================ reads

    function allowanceOf(uint256 id) external view returns (Allowance memory a, address[] memory recipients) {
        a = _allowances[id];
        recipients = _recipients[id];
    }

    /// @notice What the spender can still spend right now, and when this period ends.
    function available(uint256 id) public view returns (uint128 left, uint64 resetsAt) {
        Allowance storage a = _allowances[id];
        if (a.owner == address(0) || a.closed) return (0, 0);
        uint40 idx = _currentPeriod(a);
        uint128 spent = idx == a.periodIndex ? a.spentThisPeriod : 0;
        uint128 room = a.limit > spent ? a.limit - spent : 0;
        left = a.frozen ? 0 : (room < a.held ? room : a.held);
        resetsAt = uint64(a.start + (uint256(idx) + 1) * _seconds(a.period));
    }

    function spentThisPeriod(uint256 id) external view returns (uint128) {
        Allowance storage a = _allowances[id];
        return _currentPeriod(a) == a.periodIndex ? a.spentThisPeriod : 0;
    }

    function paymentsOf(uint256 id, uint256 offset, uint256 limit) external view returns (Payment[] memory out) {
        Payment[] storage all = _payments[id];
        if (offset >= all.length) return new Payment[](0);
        uint256 end = offset + limit > all.length ? all.length : offset + limit;
        out = new Payment[](end - offset);
        for (uint256 i = offset; i < end; i++) out[i - offset] = all[i];
    }

    function allowancesOwnedBy(address owner) external view returns (uint256[] memory) {
        return _byOwner[owner];
    }

    function allowancesFor(address spender) external view returns (uint256[] memory) {
        return _bySpender[spender];
    }

    /// @notice QOR the vault holds that no allowance has been credited with yet.
    function unallocated() public view returns (uint256) {
        return address(this).balance - totalHeld;
    }

    // ================================================================ internals

    function _timing(bytes32 nonce, uint64 expiry) internal view returns (Refusal) {
        if (block.timestamp > expiry) return Refusal.Expired;
        if (expiry > block.timestamp + MAX_REQUEST_LIFETIME) return Refusal.TooLong;
        if (nonceUsed[nonce]) return Refusal.NonceUsed;
        return Refusal.None;
    }

    function _signedBy(address signer, bytes calldata signature, string memory text) internal view returns (Refusal) {
        (bool registered, uint8 algorithmId, bytes memory pubkey, bool proven) = PQC_STATUS.pqcKeyStatus(signer);
        if (!registered || algorithmId != ML_DSA_87 || pubkey.length == 0) return Refusal.NoKey;
        if (!proven) return Refusal.KeyNotProven;
        bytes memory signed = bytes(string.concat(MSG_DOMAIN, chainId, "|", text));
        return PQC_VERIFY.pqcVerify(pubkey, signature, signed) ? Refusal.None : Refusal.BadSignature;
    }

    function _ruleOk(uint128 limit, uint128 perPayment, address[] calldata recipients) internal pure returns (bool) {
        if (limit == 0 || limit % UQOR != 0) return false;
        if (perPayment % UQOR != 0 || perPayment > limit) return false;
        if (recipients.length > MAX_RECIPIENTS) return false;
        for (uint256 i = 0; i < recipients.length; i++) if (recipients[i] == address(0)) return false;
        return true;
    }

    function _ruleAllows(uint256 id, address to, uint128 amount) internal view returns (Refusal) {
        Allowance storage a = _allowances[id];
        if (a.frozen) return Refusal.Frozen;
        if (a.perPayment != 0 && amount > a.perPayment) return Refusal.OverPaymentCap;
        address[] storage list = _recipients[id];
        if (list.length != 0) {
            bool listed;
            for (uint256 i = 0; i < list.length; i++) if (list[i] == to) listed = true;
            if (!listed) return Refusal.RecipientNotAllowed;
        }
        uint128 spent = _currentPeriod(a) == a.periodIndex ? a.spentThisPeriod : 0;
        if (uint256(spent) + amount > a.limit) return Refusal.OverLimit;
        if (amount > a.held) return Refusal.NotEnoughFunds;
        return Refusal.None;
    }

    function _creditable(uint128 credit, bytes32 fundTx) internal view returns (Refusal) {
        if (credit == 0 || credit % UQOR != 0) return Refusal.BadAmount;
        if (fundUsed[fundTx]) return Refusal.FundAlreadyUsed;
        if (credit > unallocated()) return Refusal.NotFunded;
        return Refusal.None;
    }

    /// @dev A new rule starts a new first period now; what was spent under the old rule is forgotten.
    function _setRule(uint256 id, uint128 limit, uint128 perPayment, Period period, address[] calldata recipients) internal {
        Allowance storage a = _allowances[id];
        a.limit = limit;
        a.perPayment = perPayment;
        a.period = period;
        a.start = uint40(block.timestamp);
        a.periodIndex = 0;
        a.spentThisPeriod = 0;
        delete _recipients[id];
        for (uint256 i = 0; i < recipients.length; i++) _recipients[id].push(recipients[i]);
    }

    function _currentPeriod(Allowance storage a) internal view returns (uint40) {
        return uint40((block.timestamp - a.start) / _seconds(a.period));
    }

    function _seconds(Period p) internal pure returns (uint256) {
        return p == Period.Day ? 1 days : p == Period.Week ? 7 days : 30 days;
    }

    function _send(address to, uint256 amount) internal {
        if (amount == 0) return;
        (bool ok,) = payable(to).call{value: amount}("");
        if (!ok) revert TransferFailed();
    }

    // ---------------------------------------------------------------- text helpers

    function _rule(uint128 limit, uint128 perPayment, Period period, address[] calldata recipients)
        internal
        pure
        returns (string memory s)
    {
        s = string.concat(_qor(limit), " QOR a ", period == Period.Day ? "day" : period == Period.Week ? "week" : "month");
        if (perPayment != 0) s = string.concat(s, ", at most ", _qor(perPayment), " QOR a payment");
        if (recipients.length == 0) return string.concat(s, ", to anyone.");
        s = string.concat(s, ", paid only to ");
        for (uint256 i = 0; i < recipients.length; i++) {
            s = string.concat(s, i == 0 ? "" : (i + 1 == recipients.length ? " and " : ", "), _hex(recipients[i]));
        }
        return string.concat(s, ".");
    }

    function _footer(string memory who, address account, string memory what, bytes32 nonce, uint64 expiry)
        internal
        view
        returns (string memory)
    {
        return string.concat(
            who, ": ", _hex(account), "\n",
            what, ": ", _hex32(nonce), "\n",
            "Valid until: ", _dec(expiry), "\n",
            "Vault: ", _hex(address(this))
        );
    }

    /// @dev 18-decimal wei as QOR with up to 6 decimals ("2", "0.5", "1.234567").
    function _qor(uint256 amount) internal pure returns (string memory) {
        uint256 whole = amount / 1e18;
        uint256 frac = (amount % 1e18) / UQOR;
        if (frac == 0) return _dec(whole);
        bytes memory f = bytes(_dec(frac + 1e6)); // "1" + six digits, keeps leading zeros
        uint256 n = 7;
        while (f[n - 1] == "0") n--;
        bytes memory out = new bytes(n - 1);
        for (uint256 i = 1; i < n; i++) out[i - 1] = f[i];
        return string.concat(_dec(whole), ".", string(out));
    }

    function _dec(uint256 v) internal pure returns (string memory) {
        if (v == 0) return "0";
        uint256 len;
        for (uint256 t = v; t != 0; t /= 10) len++;
        bytes memory b = new bytes(len);
        for (; v != 0; v /= 10) b[--len] = bytes1(uint8(48 + v % 10));
        return string(b);
    }

    function _hex(address a) internal pure returns (string memory) {
        return _hexBytes(abi.encodePacked(a));
    }

    function _hex32(bytes32 v) internal pure returns (string memory) {
        return _hexBytes(abi.encodePacked(v));
    }

    function _hexBytes(bytes memory data) internal pure returns (string memory) {
        bytes memory alphabet = "0123456789abcdef";
        bytes memory out = new bytes(2 + data.length * 2);
        out[0] = "0";
        out[1] = "x";
        for (uint256 i = 0; i < data.length; i++) {
            out[2 + i * 2] = alphabet[uint8(data[i]) >> 4];
            out[3 + i * 2] = alphabet[uint8(data[i]) & 0x0f];
        }
        return string(out);
    }
}
