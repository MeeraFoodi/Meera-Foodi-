"use client";

import { LegalPage } from "@/components/LegalPage";

export default function RefundPage() {
  return (
    <LegalPage
      eyebrowEn="Refunds"
      eyebrowBn="রিফান্ড"
      titleEn="Refund & Cancellation Policy"
      titleBn="রিফান্ড ও বাতিলকরণ নীতি"
      introEn="When you can cancel, how refunds reach your Meera Wallet, and what to do if something is wrong with your order."
      introBn="কখন বাতিল করা যায়, রিফান্ড কীভাবে মীরা ওয়ালেটে ফেরে, আর অর্ডারে সমস্যা হলে কী করবেন।"
      sections={[
        {
          hEn: "Food, grocery and shopping orders",
          hBn: "খাবার, গ্রোসারি ও কেনাকাটার অর্ডার",
          items: [
            { en: "An order can be cancelled until the store finishes preparing it (within 45 seconds of placing in the app). Wallet payments are refunded in full to your wallet immediately. Nothing is charged when a cash-on-delivery order is cancelled.", bn: "দোকান প্রস্তুতি শেষ করার আগে পর্যন্ত (অ্যাপে অর্ডার করার ৪৫ সেকেন্ডের মধ্যে) অর্ডার বাতিল করা যায়। ওয়ালেটে পেমেন্ট করা থাকলে সম্পূর্ণ টাকা সঙ্গে সঙ্গে ওয়ালেটে ফেরত যায়। ক্যাশ অন ডেলিভারিতে বাতিলে কোনো টাকা কাটা হয় না।" },
            { en: "After preparation has started, contact support to request cancellation — the store may not be able to stop the order.", bn: "প্রস্তুতি শুরু হয়ে গেলে বাতিলের জন্য সাপোর্টে যোগাযোগ করুন — দোকান অর্ডার থামাতে নাও পারে।" },
          ],
        },
        {
          hEn: "Rides",
          hBn: "রাইড",
          items: [
            { en: "A ride can be cancelled before the trip starts; wallet payments are fully refunded. After the trip has started a ride cannot be cancelled and the fare is not refunded.", bn: "যাত্রা শুরুর আগে পর্যন্ত রাইড বাতিল করা যায়; ওয়ালেটে পেমেন্ট করা থাকলে ভাড়া সম্পূর্ণ ফেরত যায়। যাত্রা শুরু হয়ে গেলে রাইড বাতিল করা যায় না এবং ভাড়া ফেরত হয় না।" },
          ],
        },
        {
          hEn: "Parcels",
          hBn: "পার্সেল",
          items: [
            { en: "A parcel can be cancelled before it is picked up; wallet payments are fully refunded. After pickup a parcel cannot be cancelled.", bn: "পার্সেল সংগ্রহ হওয়ার আগে পর্যন্ত বাতিল করা যায়; ওয়ালেট পেমেন্ট সম্পূর্ণ ফেরত যায়। সংগ্রহ হয়ে গেলে পার্সেল বাতিল করা যায় না।" },
          ],
        },
        {
          hEn: "Wrong, damaged or missing items",
          hBn: "ভুল, ক্ষতিগ্রস্ত বা অনুপস্থিত পণ্য",
          items: [
            { en: "If an item is wrong, damaged or missing, email support@meerafoodi.xyz right after delivery with your order number and a photo if possible. After verification we issue a wallet refund for the affected item or an equivalent solution.", bn: "ভুল, ক্ষতিগ্রস্ত বা অনুপস্থিত পণ্য পেলে ডেলিভারির পরপরই অর্ডার নম্বর ও সম্ভব হলে ছবিসহ support@meerafoodi.xyz-এ লিখুন। যাচাই করে আক্রান্ত পণ্যের টাকা ওয়ালেটে ফেরত বা সমমানের সমাধান দেওয়া হবে।" },
            { en: "Custom requests depend on what was agreed; if the request cannot be fulfilled after payment, the wallet amount is refunded.", bn: "কাস্টম রিকোয়েস্ট আগে যা ঠিক হয়েছে তার ওপর নির্ভর করে; পেমেন্টের পর অনুরোধ পূরণ করা না গেলে ওয়ালেটের টাকা ফেরত দেওয়া হয়।" },
          ],
        },
        {
          hEn: "Wallet, cashback and coupons",
          hBn: "ওয়ালেট, ক্যাশব্যাক ও কুপন",
          items: [
            { en: "Refunds are credited to Meera Wallet, not sent as cash. Wallet balance and the ৳100 welcome bonus cannot be withdrawn as cash.", bn: "রিফান্ড মীরা ওয়ালেটে যোগ হয়, নগদে পাঠানো হয় না। ওয়ালেট ব্যালেন্স ও ৳১০০ স্বাগতম বোনাস নগদে তোলা যায় না।" },
            { en: "Paying for a delivery order with Meera Wallet earns 2% cashback after delivery. Cancelled or refunded orders do not earn cashback, and cashback already credited for a refunded order is reversed.", bn: "মীরা ওয়ালেট দিয়ে ডেলিভারি অর্ডারের পেমেন্ট করলে ডেলিভারি শেষে ২% ক্যাশব্যাক যোগ হয়। বাতিল বা রিফান্ড হওয়া অর্ডারে ক্যাশব্যাক হয় না, আর রিফান্ড হওয়া অর্ডারের ক্যাশব্যাক ফিরিয়ে নেওয়া হয়।" },
            { en: "Current coupons: MEERA20 — 20% off up to ৳120 (minimum order ৳299); FREEDEL — free delivery (minimum order ৳499); FLAT50 — ৳50 off (minimum order ৳599). One coupon per order; terms may change.", bn: "চলতি কুপন: MEERA20 — ২০% ছাড় সর্বোচ্চ ৳১২০ (ন্যূনতম অর্ডার ৳২৯৯); FREEDEL — ফ্রি ডেলিভারি (ন্যূনতম অর্ডার ৳৪৯৯); FLAT50 — ৳৫০ ছাড় (ন্যূনতম অর্ডার ৳৫৯৯)। এক অর্ডারে একটি কুপন; শর্ত বদলাতে পারে।" },
          ],
        },
        {
          hEn: "Delivery area and timing",
          hBn: "ডেলিভারি এলাকা ও সময়",
          items: [
            { en: "Deliveries outside Dhaka are not available at the moment; orders outside the service areas are cancelled and refunded. Refund requests are reviewed within one working day after we receive the details.", bn: "ঢাকার বাইরে ডেলিভারি এই মুহূর্তে নেই; নির্ধারিত এলাকার বাইরের অর্ডার বাতিল ও রিফান্ড করা হয়। তথ্য পাওয়ার পর এক কর্মদিবসের মধ্যে রিফান্ডের অনুরোধ যাচাই করা হয়।" },
          ],
        },
        {
          hEn: "What is not available yet",
          hBn: "যা এখনো নেই",
          items: [
            { en: "bKash, Nagad and card/bank payments are disabled, so no gateway refunds are needed or processed. If you paid nothing outside the app, we cannot refund anything outside it — please do not send money to anyone claiming to be from Meera Foodi.", bn: "বিকাশ, নগদ ও কার্ড/ব্যাংক পেমেন্ট বন্ধ আছে, তাই গেটওয়ে রিফান্ডের প্রশ্নও নেই। অ্যাপের বাইরে কাউকে টাকা দিলে আমরা তা ফেরত দিতে পারি না — মীরা ফুডির নাম ব্যবহার করা কাউকে টাকা পাঠাবেন না।" },
          ],
        },
      ]}
    />
  );
}
