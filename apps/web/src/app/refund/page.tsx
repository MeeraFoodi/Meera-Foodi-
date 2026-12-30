"use client";

import { LegalPage } from "@/components/LegalPage";

export default function RefundPage() {
  return (
    <LegalPage
      eyebrowEn="Refunds"
      eyebrowBn="রিফান্ড"
      titleEn="Refund & Cancellation Policy"
      titleBn="রিফান্ড ও বাতিলকরণ নীতি"
      introEn="When you can cancel, what happens with cash orders, and what to do if something is wrong with your order."
      introBn="কখন বাতিল করা যায়, ক্যাশ অর্ডারে কী হয়, আর অর্ডারে সমস্যা হলে কী করবেন।"
      sections={[
        {
          hEn: "Food, grocery and shopping orders",
          hBn: "খাবার, গ্রোসারি ও কেনাকাটার অর্ডার",
          items: [
            { en: "An order can be cancelled from the order tracking page while a rider is being assigned, before pickup. Nothing is charged when a cash-on-delivery order is cancelled.", bn: "রাইডার নিয়োগের সময়, পিকআপের আগে পর্যন্ত অর্ডার ট্র্যাকিং পেজ থেকে অর্ডার বাতিল করা যায়। ক্যাশ অন ডেলিভারিতে বাতিলে কোনো টাকা কাটা হয় না।" },
            { en: "After preparation has started, contact support to request cancellation — the store may not be able to stop the order.", bn: "প্রস্তুতি শুরু হয়ে গেলে বাতিলের জন্য সাপোর্টে যোগাযোগ করুন — দোকান অর্ডার থামাতে নাও পারে।" },
          ],
        },
        {
          hEn: "Rides",
          hBn: "রাইড",
          items: [
            { en: "A ride can be cancelled before the trip starts. After the trip has started a ride cannot be cancelled and the cash fare is not refunded.", bn: "যাত্রা শুরুর আগে পর্যন্ত রাইড বাতিল করা যায়। যাত্রা শুরু হয়ে গেলে রাইড বাতিল করা যায় না এবং ক্যাশ ভাড়া ফেরত হয় না।" },
          ],
        },
        {
          hEn: "Parcels",
          hBn: "পার্সেল",
          items: [
            { en: "A parcel can be cancelled before it is picked up. After pickup a parcel cannot be cancelled.", bn: "পার্সেল সংগ্রহ হওয়ার আগে পর্যন্ত বাতিল করা যায়। সংগ্রহ হয়ে গেলে পার্সেল বাতিল করা যায় না।" },
          ],
        },
        {
          hEn: "Wrong, damaged or missing items",
          hBn: "ভুল, ক্ষতিগ্রস্ত বা অনুপস্থিত পণ্য",
          items: [
            { en: "If an item is wrong, damaged or missing, contact support from the Help page or email support@meerafoodi.xyz right after delivery with your order number and a photo if possible. After verification we arrange a replacement or refund for the affected item.", bn: "ভুল, ক্ষতিগ্রস্ত বা অনুপস্থিত পণ্য পেলে ডেলিভারির পরপরই সাহায্য পেজ থেকে সাপোর্ট টিকেট পাঠান বা অর্ডার নম্বর ও সম্ভব হলে ছবিসহ support@meerafoodi.xyz-এ লিখুন। যাচাই করে আক্রান্ত পণ্যের বদল বা টাকা ফেরতের ব্যবস্থা করা হবে।" },
            { en: "Custom Order cash totals include your estimated item prices + service charge ৳20 + delivery charge ৳60 + any extra charge the rider added when the real shop price was higher; pay the full total in cash at delivery.", bn: "কাস্টম অর্ডারের মোট নগদে আপনার দেওয়া পণ্যের আনুমানিক দাম + সার্ভিস চার্জ ৳২০ + ডেলিভারি চার্জ ৳৬০ + দোকানের আসল দাম বেশি হলে রাইডারের যোগ করা অতিরিক্ত চার্জ থাকে; হাতে পেয়ে সম্পূর্ণ টাকা ক্যাশ দিন।" },
          ],
        },
        {
          hEn: "Wallet, cashback and coupons",
          hBn: "ওয়ালেট, ক্যাশব্যাক ও কুপন",
          items: [
            { en: "Because orders are cash on delivery, nothing is prepaid and no wallet refund is needed. Meera Wallet is coming soon and is not active yet.", bn: "অর্ডার ক্যাশ অন ডেলিভারি হওয়ায় আগে থেকে টাকা দেওয়া হয় না, তাই ওয়ালেটে রিফান্ডের প্রশ্নও নেই। মীরা ওয়ালেট শীঘ্রই আসছে, এখনো চালু হয়নি।" },
            { en: "No cashback or wallet bonus is offered while online payments are switched off.", bn: "অনলাইন পেমেন্ট বন্ধ থাকায় এখন কোনো ক্যাশব্যাক বা ওয়ালেট বোনাস নেই।" },
            { en: "Current coupons: MEERA20 — 20% off up to ৳120 (minimum order ৳300); FREEDEL — free delivery (minimum order ৳499); FLAT50 — ৳50 off (minimum order ৳400). One coupon per order; the server validates every coupon.", bn: "চলতি কুপন: MEERA20 — ২০% ছাড় সর্বোচ্চ ৳১২০ (ন্যূনতম অর্ডার ৳৩০০); FREEDEL — ফ্রি ডেলিভারি (ন্যূনতম অর্ডার ৳৪৯৯); FLAT50 — ৳৫০ ছাড় (ন্যূনতম অর্ডার ৳৪০০)। এক অর্ডারে একটি কুপন; প্রতিটি কুপন সার্ভার যাচাই করে।" },
          ],
        },
        {
          hEn: "Delivery area and timing",
          hBn: "ডেলিভারি এলাকা ও সময়",
          items: [
            { en: "Deliveries outside Dhaka are not available at the moment. Support requests are reviewed within one working day after we receive the details.", bn: "ঢাকার বাইরে ডেলিভারি এই মুহূর্তে নেই। তথ্য পাওয়ার পর এক কর্মদিবসের মধ্যে সাপোর্টের অনুরোধ যাচাই করা হয়।" },
          ],
        },
        {
          hEn: "What is not available yet",
          hBn: "যা এখনো নেই",
          items: [
            { en: "Meera Wallet, bKash, Nagad and card/bank payments are disabled, so no gateway refunds are needed or processed. Please do not send money to anyone claiming to be from Meera Foodi.", bn: "মীরা ওয়ালেট, বিকাশ, নগদ ও কার্ড/ব্যাংক পেমেন্ট বন্ধ আছে, তাই গেটওয়ে রিফান্ডের প্রশ্নও নেই। মীরা ফুডির নাম ব্যবহার করা কাউকে টাকা পাঠাবেন না।" },
          ],
        },
      ]}
    />
  );
}
