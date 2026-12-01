// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {AllowanceVault} from "../src/AllowanceVault.sol";
import {MockPqcVerify, MockPqcKeyStatus} from "./mocks/PqcPrecompiles.sol";

/// Every signature here is a real ML-DSA-87 signature (FIPS 204) over the exact QoreSign
/// message-signing-v1 bytes QoreX signs, checked by a real ML-DSA-87 verifier standing in for pqcVerify.
contract AllowanceVaultTest is Test {
    address constant VERIFY = 0x0000000000000000000000000000000000000a01;
    address constant STATUS = 0x0000000000000000000000000000000000000a02;
    uint128 constant QOR = 1e18;

    AllowanceVault vault;
    MockPqcKeyStatus keys;
    address relayer = makeAddr("relayer");
    address parent = makeAddr("parent");
    address kid = makeAddr("kid");
    address shop = makeAddr("shop");
    address cafe = makeAddr("cafe");
    address thief = makeAddr("thief");
    bytes32 constant PARENT = keccak256("parent pq seed");
    bytes32 constant KID = keccak256("kid pq seed");
    bytes32 constant THIEF = keccak256("thief pq seed");

    mapping(bytes32 => bytes) pubCache;
    uint256 nonces;

    function setUp() public {
        vm.etch(VERIFY, address(new MockPqcVerify()).code);
        vm.etch(STATUS, address(new MockPqcKeyStatus()).code);
        keys = MockPqcKeyStatus(STATUS);
        vault = new AllowanceVault(relayer, "qorechain-diana");
        vm.warp(1_764_000_000);
        keys.set(parent, pub(PARENT), true);
        keys.set(kid, pub(KID), true);
        keys.set(thief, pub(THIEF), true);
    }

    // ---------------------------------------------------------------- helpers

    function pub(bytes32 seed) internal returns (bytes memory) {
        if (pubCache[seed].length == 0) {
            string[] memory cmd = new string[](4);
            (cmd[0], cmd[1], cmd[2], cmd[3]) = ("node", "test/ffi/mldsa87.mjs", "pub", vm.toString(seed));
            pubCache[seed] = vm.ffi(cmd);
        }
        return pubCache[seed];
    }

    function sign(bytes32 seed, string memory text) internal returns (bytes memory) {
        bytes memory signed = bytes(string.concat("qorechain-msg-v1|qorechain-diana|", text));
        string[] memory cmd = new string[](5);
        (cmd[0], cmd[1], cmd[2], cmd[3], cmd[4]) = ("node", "test/ffi/mldsa87.mjs", "sign", vm.toString(seed), vm.toString(signed));
        return vm.ffi(cmd);
    }

    function nonce() internal returns (bytes32) {
        return keccak256(abi.encode("nonce", ++nonces));
    }

    function soon() internal view returns (uint64) {
        return uint64(block.timestamp + 10 minutes);
    }

    function openReq(uint128 limit, uint128 perPayment, address[] memory to) internal returns (AllowanceVault.OpenRequest memory) {
        return AllowanceVault.OpenRequest(parent, kid, limit, perPayment, AllowanceVault.Period.Week, to, nonce(), soon());
    }

    /// The parent sends `funds` to the vault (a QoreX transfer), then opens the allowance.
    function give(uint128 funds, uint128 limit, uint128 perPayment, address[] memory to) internal returns (uint256 id) {
        vm.deal(address(vault), address(vault).balance + funds);
        AllowanceVault.OpenRequest memory r = openReq(limit, perPayment, to);
        bytes memory sig = sign(PARENT, vault.openMessage(r));
        vm.prank(relayer);
        id = vault.open(r, sig, funds, keccak256(abi.encode("fund", nonces)));
    }

    function anyone() internal pure returns (address[] memory) {
        return new address[](0);
    }

    function only(address a, address b) internal pure returns (address[] memory l) {
        l = new address[](2);
        (l[0], l[1]) = (a, b);
    }

    function payReq(uint256 id, address to, uint128 amount) internal returns (AllowanceVault.PayRequest memory) {
        return AllowanceVault.PayRequest(id, to, amount, nonce(), soon());
    }

    function spend(uint256 id, address to, uint128 amount) internal {
        AllowanceVault.PayRequest memory p = payReq(id, to, amount);
        bytes memory sig = sign(KID, vault.payMessage(p));
        vm.prank(relayer);
        vault.pay(p, sig);
    }

    function refusalOf(uint256 id, address to, uint128 amount) internal returns (AllowanceVault.Refusal) {
        AllowanceVault.PayRequest memory p = payReq(id, to, amount);
        return vault.checkPay(p, sign(KID, vault.payMessage(p)));
    }

    function eq(AllowanceVault.Refusal a, AllowanceVault.Refusal b) internal pure {
        assertEq(uint8(a), uint8(b));
    }

    // ---------------------------------------------------------------- the texts

    function test_OpenTextReadsLikeAPromise() public {
        AllowanceVault.OpenRequest memory r = openReq(10 * QOR, 2 * QOR, only(shop, cafe));
        string memory text = vault.openMessage(r);
        assertTrue(vm.contains(text, string.concat(
            "I give ", vm.toLowercase(vm.toString(kid)), " an allowance of 10 QOR a week, at most 2 QOR a payment, paid only to ",
            vm.toLowercase(vm.toString(shop)), " and ", vm.toLowercase(vm.toString(cafe)), ".\nI can change, freeze or close it at any time."
        )));
        assertTrue(vm.contains(text, string.concat("Vault: ", vm.toLowercase(vm.toString(address(vault))))));
    }

    function test_AmountsReadAsQor() public {
        uint256 id = give(5 * QOR, 10 * QOR, 0, anyone());
        assertTrue(vm.contains(vault.payMessage(payReq(id, shop, QOR / 2)), "Pay 0.5 QOR to "));
        assertTrue(vm.contains(vault.payMessage(payReq(id, shop, 1_234_567 * 1e12)), "Pay 1.234567 QOR to "));
        assertTrue(vm.contains(vault.payMessage(payReq(id, shop, 3 * QOR + 5e16)), "Pay 3.05 QOR to "));
    }

    // ---------------------------------------------------------------- the life of an allowance

    function test_ParentGivesKidSpendsShopIsPaid() public {
        uint256 id = give(20 * QOR, 10 * QOR, 0, anyone());
        spend(id, shop, 3 * QOR);
        assertEq(shop.balance, 3 * QOR);
        (AllowanceVault.Allowance memory a,) = vault.allowanceOf(id);
        assertEq(a.held, 17 * QOR);
        assertEq(a.totalPaid, 3 * QOR);
        (uint128 left,) = vault.available(id);
        assertEq(left, 7 * QOR);
        assertEq(vault.totalHeld(), 17 * QOR);
        assertEq(vault.paymentsOf(id, 0, 10)[0].to, shop);
    }

    function test_TheWeeklyLimitHolds() public {
        uint256 id = give(50 * QOR, 10 * QOR, 0, anyone());
        spend(id, shop, 6 * QOR);
        eq(refusalOf(id, shop, 5 * QOR), AllowanceVault.Refusal.OverLimit);
        spend(id, shop, 4 * QOR); // exactly the limit
        eq(refusalOf(id, shop, 1e12), AllowanceVault.Refusal.OverLimit);
    }

    function test_ANewWeekBringsANewLimit() public {
        uint256 id = give(50 * QOR, 10 * QOR, 0, anyone());
        spend(id, shop, 10 * QOR);
        (, uint64 resetsAt) = vault.available(id);
        vm.warp(resetsAt);
        (uint128 left,) = vault.available(id);
        assertEq(left, 10 * QOR);
        spend(id, shop, 10 * QOR);
        assertEq(shop.balance, 20 * QOR);
    }

    function test_ThePerPaymentCapHolds() public {
        uint256 id = give(50 * QOR, 10 * QOR, 2 * QOR, anyone());
        eq(refusalOf(id, shop, 3 * QOR), AllowanceVault.Refusal.OverPaymentCap);
        spend(id, shop, 2 * QOR);
    }

    function test_OnlyNamedPeopleCanBePaid() public {
        uint256 id = give(50 * QOR, 10 * QOR, 0, only(shop, cafe));
        spend(id, cafe, QOR);
        eq(refusalOf(id, thief, QOR), AllowanceVault.Refusal.RecipientNotAllowed);
    }

    function test_SpendingNeverExceedsWhatIsHeld() public {
        uint256 id = give(3 * QOR, 10 * QOR, 0, anyone());
        eq(refusalOf(id, shop, 4 * QOR), AllowanceVault.Refusal.NotEnoughFunds);
        (uint128 left,) = vault.available(id);
        assertEq(left, 3 * QOR);
    }

    // ---------------------------------------------------------------- thieves and mistakes

    function test_QDay_AStolenClassicalKeyCannotSpend() public {
        uint256 id = give(20 * QOR, 10 * QOR, 0, anyone());
        // The thief holds the kid's secp256k1 key, so can submit anything, but can only sign ML-DSA-87 with their own key.
        AllowanceVault.PayRequest memory p = payReq(id, thief, 5 * QOR);
        eq(vault.checkPay(p, sign(THIEF, vault.payMessage(p))), AllowanceVault.Refusal.BadSignature);
    }

    function test_TheParentCannotSpendTheKidsAllowance() public {
        uint256 id = give(20 * QOR, 10 * QOR, 0, anyone());
        AllowanceVault.PayRequest memory p = payReq(id, parent, QOR);
        eq(vault.checkPay(p, sign(PARENT, vault.payMessage(p))), AllowanceVault.Refusal.BadSignature);
    }

    function test_ASignedPaymentCannotBeRedirected() public {
        uint256 id = give(20 * QOR, 10 * QOR, 0, anyone());
        AllowanceVault.PayRequest memory p = payReq(id, shop, QOR);
        bytes memory sig = sign(KID, vault.payMessage(p));
        p.to = thief;
        eq(vault.checkPay(p, sig), AllowanceVault.Refusal.BadSignature);
        p.to = shop;
        p.amount = 9 * QOR;
        eq(vault.checkPay(p, sig), AllowanceVault.Refusal.BadSignature);
    }

    function test_APaymentWorksOnce() public {
        uint256 id = give(20 * QOR, 10 * QOR, 0, anyone());
        AllowanceVault.PayRequest memory p = payReq(id, shop, QOR);
        bytes memory sig = sign(KID, vault.payMessage(p));
        vm.prank(relayer);
        vault.pay(p, sig);
        vm.prank(relayer);
        vm.expectRevert(abi.encodeWithSelector(AllowanceVault.Refused.selector, AllowanceVault.Refusal.NonceUsed));
        vault.pay(p, sig);
    }

    function test_AnOldOrOverlongRequestIsRefused() public {
        uint256 id = give(20 * QOR, 10 * QOR, 0, anyone());
        AllowanceVault.PayRequest memory p = payReq(id, shop, QOR);
        bytes memory sig = sign(KID, vault.payMessage(p));
        vm.warp(p.expiry + 1);
        eq(vault.checkPay(p, sig), AllowanceVault.Refusal.Expired);
        p.expiry = uint64(block.timestamp + 2 hours);
        eq(vault.checkPay(p, sig), AllowanceVault.Refusal.TooLong);
    }

    function test_ASpenderWithoutAProvenKeyCannotSpend() public {
        uint256 id = give(20 * QOR, 10 * QOR, 0, anyone());
        keys.set(kid, pub(KID), false);
        eq(refusalOf(id, shop, QOR), AllowanceVault.Refusal.KeyNotProven);
        keys.clear(kid);
        eq(refusalOf(id, shop, QOR), AllowanceVault.Refusal.NoKey);
    }

    function test_OnlyTheRelayerSubmits() public {
        uint256 id = give(20 * QOR, 10 * QOR, 0, anyone());
        AllowanceVault.PayRequest memory p = payReq(id, shop, QOR);
        bytes memory sig = sign(KID, vault.payMessage(p));
        vm.prank(kid);
        vm.expectRevert(AllowanceVault.NotAttester.selector);
        vault.pay(p, sig);
    }

    function test_DustAndZeroAreRefused() public {
        uint256 id = give(20 * QOR, 10 * QOR, 0, anyone());
        eq(refusalOf(id, shop, 0), AllowanceVault.Refusal.BadAmount);
        eq(refusalOf(id, shop, 1e12 + 1), AllowanceVault.Refusal.BadAmount);
    }

    // ---------------------------------------------------------------- money in

    function test_TheRelayerCannotCreditMoneyTheVaultNeverReceived() public {
        AllowanceVault.OpenRequest memory r = openReq(10 * QOR, 0, anyone());
        bytes memory sig = sign(PARENT, vault.openMessage(r));
        vm.prank(relayer);
        vm.expectRevert(abi.encodeWithSelector(AllowanceVault.Refused.selector, AllowanceVault.Refusal.NotFunded));
        vault.open(r, sig, 5 * QOR, keccak256("fake transfer"));
    }

    function test_OneTransferFundsOneAllowanceOnce() public {
        uint256 id = give(10 * QOR, 10 * QOR, 0, anyone());
        vm.deal(address(vault), address(vault).balance + 10 * QOR);
        bytes32 used = keccak256(abi.encode("fund", nonces));
        vm.prank(relayer);
        vm.expectRevert(abi.encodeWithSelector(AllowanceVault.Refused.selector, AllowanceVault.Refusal.FundAlreadyUsed));
        vault.topUp(id, 10 * QOR, used);
    }

    function test_MoneyGivenToOneAllowanceCannotBeCreditedAgain() public {
        give(10 * QOR, 10 * QOR, 0, anyone());
        assertEq(vault.unallocated(), 0);
        AllowanceVault.OpenRequest memory r = openReq(10 * QOR, 0, anyone());
        bytes memory sig = sign(PARENT, vault.openMessage(r));
        vm.prank(relayer);
        vm.expectRevert(abi.encodeWithSelector(AllowanceVault.Refused.selector, AllowanceVault.Refusal.NotFunded));
        vault.open(r, sig, 1 * QOR, keccak256("another transfer"));
    }

    function test_TopUpAddsToWhatIsHeld() public {
        uint256 id = give(5 * QOR, 10 * QOR, 0, anyone());
        vm.deal(address(vault), address(vault).balance + 7 * QOR);
        vm.prank(relayer);
        vault.topUp(id, 7 * QOR, keccak256("top-up"));
        (AllowanceVault.Allowance memory a,) = vault.allowanceOf(id);
        assertEq(a.held, 12 * QOR);
    }

    // ---------------------------------------------------------------- the owner's controls

    function change(uint256 id, uint128 limit, uint128 perPayment, address[] memory to, bool frozen, bytes32 seed)
        internal
        returns (AllowanceVault.ChangeRequest memory c, bytes memory sig)
    {
        c = AllowanceVault.ChangeRequest(id, limit, perPayment, AllowanceVault.Period.Week, to, frozen, nonce(), soon());
        sig = sign(seed, vault.changeMessage(c));
    }

    function test_FreezeStopsSpendingAndUnfreezeResumes() public {
        uint256 id = give(20 * QOR, 10 * QOR, 0, anyone());
        (AllowanceVault.ChangeRequest memory c, bytes memory sig) = change(id, 10 * QOR, 0, anyone(), true, PARENT);
        assertTrue(vm.contains(vault.changeMessage(c), "It is frozen: nothing can be spent until I unfreeze it."));
        vm.prank(relayer);
        vault.change(c, sig);
        eq(refusalOf(id, shop, QOR), AllowanceVault.Refusal.Frozen);
        (uint128 left,) = vault.available(id);
        assertEq(left, 0);
        (c, sig) = change(id, 10 * QOR, 0, anyone(), false, PARENT);
        vm.prank(relayer);
        vault.change(c, sig);
        spend(id, shop, QOR);
    }

    function test_OnlyTheOwnersKeyChangesTheRule() public {
        uint256 id = give(20 * QOR, 10 * QOR, 0, anyone());
        (AllowanceVault.ChangeRequest memory c, bytes memory sig) = change(id, 1000 * QOR, 0, anyone(), false, KID);
        eq(vault.checkChange(c, sig), AllowanceVault.Refusal.BadSignature); // the kid cannot raise their own limit
    }

    function test_ChangingTheRuleTakesEffectAtOnce() public {
        uint256 id = give(50 * QOR, 10 * QOR, 0, anyone());
        (AllowanceVault.ChangeRequest memory c, bytes memory sig) = change(id, 20 * QOR, 5 * QOR, only(shop, cafe), false, PARENT);
        vm.prank(relayer);
        vault.change(c, sig);
        eq(refusalOf(id, thief, QOR), AllowanceVault.Refusal.RecipientNotAllowed);
        eq(refusalOf(id, shop, 6 * QOR), AllowanceVault.Refusal.OverPaymentCap);
        spend(id, shop, 5 * QOR);
    }

    function test_CloseReturnsEverythingToTheOwner() public {
        uint256 id = give(20 * QOR, 10 * QOR, 0, anyone());
        spend(id, shop, 4 * QOR);
        AllowanceVault.CloseRequest memory c = AllowanceVault.CloseRequest(id, nonce(), soon());
        bytes memory sig = sign(PARENT, vault.closeMessage(c));
        vm.prank(relayer);
        vault.close(c, sig);
        assertEq(parent.balance, 16 * QOR);
        assertEq(vault.totalHeld(), 0);
        eq(refusalOf(id, shop, QOR), AllowanceVault.Refusal.NoAllowance);
    }

    function test_TheSpenderCannotCloseAndPocketIt() public {
        uint256 id = give(20 * QOR, 10 * QOR, 0, anyone());
        AllowanceVault.CloseRequest memory c = AllowanceVault.CloseRequest(id, nonce(), soon());
        eq(vault.checkClose(c, sign(KID, vault.closeMessage(c))), AllowanceVault.Refusal.BadSignature);
    }

    function test_NonsenseRulesAreRefused() public {
        AllowanceVault.OpenRequest memory r = openReq(0, 0, anyone());
        eq(vault.checkOpen(r, hex"00"), AllowanceVault.Refusal.BadRule);
        r = openReq(5 * QOR, 6 * QOR, anyone()); // a payment cap above the limit
        eq(vault.checkOpen(r, hex"00"), AllowanceVault.Refusal.BadRule);
        address[] memory four = new address[](4);
        (four[0], four[1], four[2], four[3]) = (shop, cafe, thief, parent);
        r = openReq(5 * QOR, 0, four);
        eq(vault.checkOpen(r, hex"00"), AllowanceVault.Refusal.BadRule);
    }

    function test_ListsByOwnerAndSpender() public {
        uint256 a = give(5 * QOR, 5 * QOR, 0, anyone());
        uint256 b = give(5 * QOR, 5 * QOR, 0, anyone());
        assertEq(vault.allowancesOwnedBy(parent).length, 2);
        assertEq(vault.allowancesFor(kid)[1], b);
        assertEq(a, 1);
    }

    /// Any single flipped bit in a real ML-DSA-87 payment signature is refused.
    /// forge-config: default.fuzz.runs = 16
    function testFuzz_AnyFlippedBitIsRefused(uint16 at, uint8 bit) public {
        uint256 id = give(20 * QOR, 10 * QOR, 0, anyone());
        AllowanceVault.PayRequest memory p = payReq(id, shop, QOR);
        bytes memory sig = sign(KID, vault.payMessage(p));
        uint256 i = uint256(at) % sig.length;
        sig[i] = bytes1(uint8(sig[i]) ^ uint8(1 << (bit % 8)));
        eq(vault.checkPay(p, sig), AllowanceVault.Refusal.BadSignature);
    }

    // ---------------------------------------------------------------- periods and lifecycle edges

    function giveFor(AllowanceVault.Period period, uint128 funds, uint128 limit) internal returns (uint256 id) {
        vm.deal(address(vault), address(vault).balance + funds);
        AllowanceVault.OpenRequest memory r = AllowanceVault.OpenRequest(parent, kid, limit, 0, period, anyone(), nonce(), soon());
        bytes memory sig = sign(PARENT, vault.openMessage(r));
        vm.prank(relayer);
        id = vault.open(r, sig, funds, keccak256(abi.encode("fund-p", nonces)));
    }

    function test_ADailyLimitResetsEveryDay() public {
        uint256 id = giveFor(AllowanceVault.Period.Day, 10 * QOR, 2 * QOR);
        spend(id, shop, 2 * QOR);
        eq(refusalOf(id, shop, 1e12), AllowanceVault.Refusal.OverLimit);
        vm.warp(block.timestamp + 1 days);
        spend(id, shop, 2 * QOR);
    }

    function test_AMonthlyLimitLastsThirtyDays() public {
        uint256 id = giveFor(AllowanceVault.Period.Month, 10 * QOR, 3 * QOR);
        spend(id, shop, 3 * QOR);
        vm.warp(block.timestamp + 29 days);
        eq(refusalOf(id, shop, QOR), AllowanceVault.Refusal.OverLimit);
        vm.warp(block.timestamp + 1 days);
        spend(id, shop, QOR);
    }

    function test_TheTextNamesThePeriod() public {
        AllowanceVault.OpenRequest memory r = openReq(QOR, 0, anyone());
        r.period = AllowanceVault.Period.Day;
        assertTrue(vm.contains(vault.openMessage(r), "1 QOR a day, to anyone."));
        r.period = AllowanceVault.Period.Month;
        assertTrue(vm.contains(vault.openMessage(r), "1 QOR a month, to anyone."));
    }

    function test_ANewRuleStartsAFreshPeriod() public {
        uint256 id = give(50 * QOR, 5 * QOR, 0, anyone());
        spend(id, shop, 5 * QOR);
        (AllowanceVault.ChangeRequest memory c, bytes memory sig) = change(id, 5 * QOR, 0, anyone(), false, PARENT);
        vm.prank(relayer);
        vault.change(c, sig);
        assertEq(vault.spentThisPeriod(id), 0);
        spend(id, shop, 5 * QOR);
    }

    function test_AClosedAllowanceCannotBeToppedUpOrClosedTwice() public {
        uint256 id = give(5 * QOR, 5 * QOR, 0, anyone());
        AllowanceVault.CloseRequest memory c = AllowanceVault.CloseRequest(id, nonce(), soon());
        bytes memory sig = sign(PARENT, vault.closeMessage(c));
        vm.prank(relayer);
        vault.close(c, sig);
        vm.deal(address(vault), address(vault).balance + QOR);
        vm.prank(relayer);
        vm.expectRevert(abi.encodeWithSelector(AllowanceVault.Refused.selector, AllowanceVault.Refusal.NoAllowance));
        vault.topUp(id, QOR, keccak256("late top-up"));
        AllowanceVault.CloseRequest memory again = AllowanceVault.CloseRequest(id, nonce(), soon());
        eq(vault.checkClose(again, sign(PARENT, vault.closeMessage(again))), AllowanceVault.Refusal.NoAllowance);
    }

    function test_PaymentsListInOrderWithTimes() public {
        uint256 id = give(20 * QOR, 10 * QOR, 0, anyone());
        spend(id, shop, QOR);
        vm.warp(block.timestamp + 60);
        spend(id, cafe, 2 * QOR);
        AllowanceVault.Payment[] memory ps = vault.paymentsOf(id, 0, 10);
        assertEq(ps.length, 2);
        assertEq(ps[1].to, cafe);
        assertEq(ps[1].amount, 2 * QOR);
        assertEq(ps[1].at, ps[0].at + 60);
        assertEq(vault.paymentsOf(id, 5, 10).length, 0);
    }

    function test_AvailableTellsWhenThePeriodEnds() public {
        uint256 id = give(20 * QOR, 10 * QOR, 0, anyone());
        (, uint64 resetsAt) = vault.available(id);
        assertEq(resetsAt, block.timestamp + 7 days);
    }
}
