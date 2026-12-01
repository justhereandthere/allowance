import { QOR } from "../lib/chain.js";
import { Mark } from "../ui/Mark.js";
import { Passbook } from "../ui/Passbook.js";

/** 1600×900 cover for the fest page and social cards. Not linked. */
export default function Cover() {
  return (
    <div className="cover">
      <div className="cover-l">
        <div className="brand" style={{ fontSize: 34 }}>
          <Mark size={38} />
          Allowance
        </div>
        <h1 style={{ fontSize: 104 }}>
          Pocket money
          <br />
          the chain keeps <em>honest.</em>
        </h1>
        <p className="lede" style={{ fontSize: 25 }}>
          A rule you set, a spender who signs, and a vault on QoreChain that checks every ML-DSA-87 signature with pqcVerify.
        </p>
      </div>
      <div className="cover-r">
        <Passbook
          sample
          d={{
            id: "0001",
            owner: "qor1nzj0ddveswlhp3nsen7j5zul0snqz7hdwulc7j",
            spender: "qor1drjmey88nldc5zztyqtpq3unncgsf9gdc40345",
            limit: QOR,
            perPayment: QOR / 2n,
            period: 1,
            recipients: [],
            left: (7n * QOR) / 10n,
            spent: (3n * QOR) / 10n,
            held: (12n * QOR) / 10n,
            resetsAt: 0,
            frozen: false,
            closed: false,
            rows: [
              { when: "1 Dec, 13:32", what: "To qor1c04psl…3skwda", amount: (3n * QOR) / 10n, stamp: "paid" },
              { when: "1 Dec, 13:34", what: "To qor1c04psl…3skwda", amount: (6n * QOR) / 10n, stamp: "refused", note: "Too much in one payment" },
            ],
          }}
        />
      </div>
    </div>
  );
}
