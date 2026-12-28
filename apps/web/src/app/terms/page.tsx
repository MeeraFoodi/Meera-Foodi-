"use client";

import { LegalPage } from "@/components/LegalPage";

export default function TermsPage() {
  return (
    <LegalPage
      eyebrowEn="Terms"
      eyebrowBn="শর্তাবলী"
      titleEn="Terms of Service"
      titleBn="ব্যবহারের শর্তাবলী"
      introEn="The rules for using Meera Foodi's app, website and partner portals, both in Bangla and English."
      introBn="মীরা ফুডির অ্যাপ, ওয়েবসাইট ও পার্টনার পোর্টাল ব্যবহারের নিয়ম, বাংলা ও ইংরেজিতে।"
      sections={[
        {
          hEn: "1. Acceptance",
          hBn: "১. সম্মতি",
          items: [
            { en: "By using the app or website, or by creating an account, you agree to these Terms, the Privacy Policy and the Refund & Cancellation Policy. If you do not agree, please do not use the service.", bn: "অ্যাপ বা ওয়েবসাইট ব্যবহার করে বা অ্যাকাউন্ট খুলে আপনি এই শর্তাবলী, প্রাইভেসি পলিসি ও রিফান্ড-বাতিলকরণ নীতিতে সম্মত হচ্ছেন। সম্মত না হলে সেবাটি ব্যবহার করবেন না।" },
            { en: "You must be at least 13 years old (18 or older to use wallet, ride and partner features) and able to provide accurate details.", bn: "আপনার বয়স কমপক্ষে ১৩ বছর হতে হবে (ওয়ালেট, রাইড ও পার্টনার সুবিধার জন্য ১৮+), আর সঠিক তথ্য দেওয়ার সামর্থ্য থাকতে হবে।" },
          ],
        },
        {
          hEn: "2. Your account",
          hBn: "২. আপনার অ্যাকাউন্ট",
          items: [
            { en: "Provide accurate name, mobile number and address details. You are responsible for keeping your password, recovery code and OTP confidential, and for orders or bookings made from your account.", bn: "সঠিক নাম, মোবাইল নম্বর ও ঠিকানা দিন। পাসওয়ার্ড, রিকভারি কোড ও OTP গোপন রাখা এবং আপনার অ্যাকাউন্ট থেকে করা অর্ডার বা বুকিংয়ের দায় আপনার।" },
            { en: "Registration and phone/email verification use real one-time codes. You can delete your account at any time from the app's Settings or the website's Delete account page. In this version accounts are stored on each device/browser separately, so a new device needs a new sign-in verification.", bn: "রেজিস্ট্রেশন ও মোবাইল/ইমেইল যাচাই সত্যিকারের ওয়ান-টাইম কোড দিয়ে হয়। যেকোনো সময় অ্যাপের Settings বা ওয়েবসাইটের অ্যাকাউন্ট মুছে ফেলার পেজ থেকে অ্যাকাউন্ট মুছতে পারেন। এই সংস্করণে অ্যাকাউন্ট প্রতিটি ডিভাইস/ব্রাউজারে আলাদাভাবে থাকে, তাই নতুন ডিভাইসে নতুন করে যাচাই করতে হয়।" },
          ],
        },
        {
          hEn: "3. Orders, rides, parcels and custom requests",
          hBn: "৩. অর্ডার, রাইড, পার্সেল ও কাস্টম রিকোয়েস্ট",
          items: [
            { en: "Product prices are shown in BDT with VAT included; delivery fees and coupon discounts are shown before checkout. Availability depends on stock. Delivery times shown are estimates and may vary with traffic, weather and order load.", bn: "পণ্যের দাম টাকায় ভ্যাটসহ দেখানো হয়; ডেলিভারি চার্জ ও কুপন ছাড় চেকআউটের আগে দেখানো হয়। পণ্য স্টকের ওপর নির্ভরশীল। দেখানো ডেলিভারি সময় আনুমানিক, রাস্তা, আবহাওয়া ও অর্ডারের চাপে বদলাতে পারে।" },
            { en: "Coupons are valid only under their stated conditions (minimum order, validity), one per order. Misuse of coupons or wallet bonuses may lead to account restrictions.", bn: "কুপন শুধু উল্লিখিত শর্তে (ন্যূনতম অর্ডার, মেয়াদ) চলে, এক অর্ডারে একটি। কুপন বা ওয়ালেট বোনাসের অপব্যবহারে অ্যাকাউন্ট সীমিত করা হতে পারে।" },
            { en: "Cancellation and refunds follow the Refund & Cancellation Policy. Share the delivery OTP only with the rider at your address.", bn: "বাতিল ও রিফান্ড রিফান্ড-বাতিলকরণ নীতি অনুযায়ী হবে। ডেলিভারি OTP শুধু আপনার ঠিকানায় আসা রাইডারকেই দিন।" },
          ],
        },
        {
          hEn: "4. Wallet and payments",
          hBn: "৪. ওয়ালেট ও পেমেন্ট",
          items: [
            { en: "Cash on delivery and Meera Wallet are the active payment methods. bKash, Nagad and card/bank payments are not available yet. The ৳100 welcome bonus is given once per mobile number; wallet balance and cashback can be used inside the app for orders, rides and parcels and cannot be withdrawn as cash.", bn: "ক্যাশ অন ডেলিভারি ও মীরা ওয়ালেট চালু পেমেন্ট পদ্ধতি। বিকাশ, নগদ ও কার্ড/ব্যাংক পেমেন্ট এখনো নেই। ৳১০০ স্বাগতম বোনাস প্রতি মোবাইল নম্বরে একবার; ওয়ালেট ব্যালেন্স ও ক্যাশব্যাক অ্যাপের ভেতরে অর্ডার, রাইড ও পার্সেলে ব্যবহার করা যায়, নগদে তোলা যায় না।" },
            { en: "Meera Wallet is an in-app advance/credit record, not a bank account or licensed mobile financial service.", bn: "মীরা ওয়ালেট অ্যাপের ভেতরের অগ্রিম/ক্রেডিট হিসাব, ব্যাংক অ্যাকাউন্ট বা লাইসেন্সপ্রাপ্ত মোবাইল ফাইন্যান্সিয়াল সার্ভিস নয়।" },
          ],
        },
        {
          hEn: "5. Acceptable use",
          hBn: "৫. গ্রহণযোগ্য ব্যবহার",
          items: [
            { en: "Using the service for unlawful, harmful, abusive or fraudulent activity, sending false requests, or interfering with the service's security is prohibited. We may suspend or cancel accounts, orders or applications that break these rules.", bn: "আইনবিরোধী, ক্ষতিকর, অপমানজনক বা প্রতারণামূলক কাজ, মিথ্যা রিকোয়েস্ট পাঠানো বা সেবার নিরাপত্তায় হস্তক্ষেপ নিষিদ্ধ। নিয়ম ভাঙলে অ্যাকাউন্ট, অর্ডার বা আবেদন স্থগিত বা বাতিল করা হতে পারে।" },
          ],
        },
        {
          hEn: "6. Partner portals",
          hBn: "৬. পার্টনার পোর্টাল",
          items: [
            { en: "Merchant and rider portals unlock only after an application is approved by our team. Partners must provide correct shop, identity, licence and vehicle documents where applicable and follow applicable food-safety and traffic laws.", bn: "মার্চেন্ট ও রাইডার পোর্টাল আমাদের টিম আবেদন অনুমোদন করলেই খোলে। পার্টনারদের সঠিক দোকান, পরিচয়, লাইসেন্স ও যানবাহনের কাগজপত্র দিতে হবে এবং খাদ্য নিরাপত্তা ও ট্রাফিক আইন মানতে হবে।" },
            { en: "Browser location sharing on the rider portal is only for active bookings. Closing the tab or turning sharing off stops new updates; do not share someone else's tracking code.", bn: "রাইডার পোর্টালে ব্রাউজারের লোকেশন শেয়ার শুধু চলমান বুকিংয়ের জন্য। ট্যাব বন্ধ করলে বা শেয়ার বন্ধ করলে নতুন আপডেট যাওয়া বন্ধ হয়; অন্যের ট্র্যাকিং কোড ব্যবহার করবেন না।" },
          ],
        },
        {
          hEn: "7. Service availability and third parties",
          hBn: "৭. সেবার প্রাপ্যতা ও তৃতীয় পক্ষ",
          items: [
            { en: "Some features depend on third-party services (SMSGate and the gateway phone, Resend, Google, OpenStreetMap, OpenRouteService/OSRM, Cloudflare). They may be slow or unavailable at times. We may change, pause or stop any part of the service, and major changes to these terms will be announced in the app or website.", bn: "কিছু সুবিধা তৃতীয় পক্ষের সেবার ওপর নির্ভর করে (SMSGate ও গেটওয়ে ফোন, Resend, Google, OpenStreetMap, OpenRouteService/OSRM, Cloudflare)। এগুলো মাঝে মাঝে ধীর বা বন্ধ থাকতে পারে। যেকোনো অংশ বদলানো, সাময়িক বন্ধ বা বন্ধ করা হতে পারে; শর্তাবলীর বড় পরিবর্তন অ্যাপ বা ওয়েবসাইটে জানানো হবে।" },
            { en: "In this version, order, wallet and account records are stored on your device. Losing your device or clearing app/browser data removes them and we cannot restore them from a server.", bn: "এই সংস্করণে অর্ডার, ওয়ালেট ও অ্যাকাউন্টের হিসাব আপনার ডিভাইসে থাকে। ডিভাইস হারালে বা অ্যাপ/ব্রাউজারের ডেটা মুছলে তা মুছে যায় এবং সার্ভার থেকে ফিরিয়ে দেওয়া আমাদের পক্ষে সম্ভব নয়।" },
          ],
        },
        {
          hEn: "8. Liability, termination and law",
          hBn: "৮. দায়, বাতিলকরণ ও আইন",
          items: [
            { en: "The service is provided “as is”. To the extent permitted by law, Meera Foodi is not liable for indirect losses or for failures caused by events beyond its control. Nothing in these terms limits rights that cannot be limited under Bangladeshi law.", bn: "সেবাটি “যেমন আছে তেমন” দেওয়া হয়। আইনের অনুমিত সীমা পর্যন্ত, মীরা ফুডি পরোক্ষ ক্ষতি বা নিয়ন্ত্রণের বাইরের ঘটনায় সৃষ্ট ব্যর্থতার জন্য দায়ী নয়। বাংলাদেশি আইনে যা সীমাবদ্ধ করা যায় না, এই শর্তাবলী তা সীমিত করে না।" },
            { en: "These terms are governed by the laws of Bangladesh, and disputes are subject to the courts of Dhaka. If any provision is found unenforceable, the remaining provisions stay in force.", bn: "এই শর্তাবলী বাংলাদেশের আইনে পরিচালিত এবং বিরোধ ঢাকার আদালতের এখতিয়ারে থাকবে। কোনো ধারা অকার্যকর প্রমাণিত হলে বাকি ধারাগুলো বলবৎ থাকবে।" },
          ],
        },
      ]}
    />
  );
}
