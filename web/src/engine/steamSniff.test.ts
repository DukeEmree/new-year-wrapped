import { describe, expect, test } from "bun:test";
import { hasSteamTransaction } from "./steamSniff";

describe("hasSteamTransaction", () => {
  test("English MDY block with discount and EUR (fixture shape)", () => {
    const text = "Dec 1, 2026\nExample Game Alpha\nPurchase\nVisa **00\n-50%\n40,00€ 20,00€\n20,00€\n";
    expect(hasSteamTransaction(text)).toBe(true);
  });
  test("DMY, USD, refund and gift purchase", () => {
    expect(hasSteamTransaction("12 Jan 2026\nSynthetic Game\nPurchase\n$19.99\n")).toBe(true);
    expect(hasSteamTransaction("3 Feb 2026\nSome Game\nRefund\n$9.99\n")).toBe(true);
    expect(hasSteamTransaction("Oct 15, 2026\nGame\nGift Purchase\nVisa **00\n£14.99\n")).toBe(true);
  });
  test("Turkish months, kinds and TL", () => {
    expect(hasSteamTransaction("3 Eyl 2026\nOyun\nSatın Alım\n199,99 TL\n")).toBe(true);
    expect(hasSteamTransaction("14 Ağu 2026\nOyun\nHediye Satın Alımı\n49,90 TRY\n")).toBe(true);
    expect(hasSteamTransaction("1 Oca 2026\nOyun\nİade\n10,00 TL\n")).toBe(true);
  });
  test("the transaction may come after non-matching blocks and noise", () => {
    const text = "Purchase history\nDate Items Type Total\n1 Mar 2026\nWallet note only\n2 Mar 2026\nGame\nPurchase\n$5.00\n";
    expect(hasSteamTransaction(text)).toBe(true);
  });
  test("random notes, chats and incomplete blocks are rejected", () => {
    expect(hasSteamTransaction("")).toBe(false);
    expect(hasSteamTransaction("shopping list\nmilk\neggs $3\n")).toBe(false);
    expect(hasSteamTransaction("Meeting on 12 Jan 2026 about the purchase of $20 stuff\n")).toBe(false);
    // date + kind but no amount; date + amount but no kind; kind with no item before it
    expect(hasSteamTransaction("12 Jan 2026\nGame\nPurchase\n")).toBe(false);
    expect(hasSteamTransaction("12 Jan 2026\nGame\n$19.99\n")).toBe(false);
    expect(hasSteamTransaction("12 Jan 2026\nPurchase\n$19.99\n")).toBe(false);
    // only a gift note before the kind (the Python parser drops those)
    expect(hasSteamTransaction("12 Jan 2026\nGift sent to someone\nGift Purchase\n$19.99\n")).toBe(false);
  });
});
