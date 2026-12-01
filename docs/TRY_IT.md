# Try Allowance in a minute

Everything runs on the QoreChain **diana testnet** with test QOR.

1. Install [QoreX](https://chromewebstore.google.com/detail/qorex/cflpnggbnnifibblifgbeobogdpfjpcg) and switch it to
   the testnet: click its version number seven times, then **Switch to testnet (diana)**.
2. Open https://allowance-qore.vercel.app/try and press **Connect QoreX**. If your account has no ML-DSA-87 key
   yet, press **Register my key** (a 1 uqor self-send that registers it).
3. Press **Give me a demo allowance**. The demo owner signs and funds one for you: 1.5 QOR, 1 QOR a week, at
   most 0.5 QOR a payment, to anyone.
4. On your allowance page, pay **0.3 QOR** to any `qor1` address: one message in QoreX, then **PAID**.
5. Now try **0.6 QOR**. The page warns that the vault would refuse it; press **Try anyway** and the vault
   refuses it with `OverPaymentCap` (its `checkPay`, run against the deployed vault, so nothing is
   written), stamped **REFUSED** in the ledger.
6. Pay 0.5 and 0.3 more: the second goes over the week's 1 QOR and is refused with `OverLimit`.

To be the owner instead, use **Give an allowance**: write a rule, sign it, send the QOR from QoreX (a
hybrid-signed transfer), and open it. Then freeze it, change it or close it and get the rest back.
