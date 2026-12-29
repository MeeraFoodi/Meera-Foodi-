"use client";

import { LegalPage } from "@/components/LegalPage";

export default function PrivacyPage() {
  return (
    <LegalPage
      eyebrowEn="Privacy"
      eyebrowBn="প্রাইভেসি"
      titleEn="Privacy Policy"
      titleBn="প্রাইভেসি পলিসি"
      introEn="What data Meera Foodi uses, where it is stored and how you can remove it — written to match how the app and website actually work today."
      introBn="মীরা ফুডি কী কী তথ্য ব্যবহার করে, কোথায় রাখে আর কীভাবে মুছে ফেলবেন — অ্যাপ ও ওয়েবসাইট আসলে যেভাবে কাজ করে তার সাথে মিলিয়ে লেখা।"
      sections={[
        {
          hEn: "1. Data stored on your device or browser",
          hBn: "১. আপনার ডিভাইস বা ব্রাউজারে থাকা তথ্য",
          items: [
            { en: "Account details (name, mobile number, email), salted SHA-256 password hash, recovery code, addresses, cart, custom requests and partner applications stay in the app's local storage on your phone or in this browser's local storage on the website.", bn: "অ্যাকাউন্টের তথ্য (নাম, মোবাইল নম্বর, ইমেইল), সল্টসহ SHA-256 পাসওয়ার্ড হ্যাশ, রিকভারি কোড, ঠিকানা, কার্ট, কাস্টম রিকোয়েস্ট ও পার্টনার আবেদন আপনার ফোনের অ্যাপ স্টোরেজে বা ওয়েবসাইটের ক্ষেত্রে এই ব্রাউজারের লোকাল স্টোরেজে থাকে।" },
            { en: "Orders, rides, parcels, support tickets and in-app notifications are stored in our Cloudflare Worker KV so the shop, rider and support team can process them and you can track them on any device with the order/ticket ID. A random device key stored in your app/browser lets the Worker deliver your order notifications and support replies to your inbox. Clearing browser data or deleting the app removes the local copy and that device key.", bn: "অর্ডার, রাইড, পার্সেল, সাপোর্ট টিকেট ও ইন-অ্যাপ নোটিফিকেশন আমাদের Cloudflare Worker KV-তে থাকে যাতে দোকান, রাইডার ও সাপোর্ট টিম সেগুলো প্রসেস করতে পারে এবং অর্ডার/টিকেট আইডি দিয়ে যেকোনো ডিভাইস থেকে ট্র্যাক করা যায়। অ্যাপ/ব্রাউজারে থাকা একটি র‍্যান্ডম ডিভাইস কী দিয়ে Worker আপনার অর্ডারের নোটিফিকেশন ও সাপোর্টের উত্তর আপনার ইনবক্সে পৌঁছায়। ব্রাউজার ডেটা মুছলে বা অ্যাপ মুছলে লোকাল কপি ও ওই ডিভাইস কী মুছে যায়।" },
          ],
        },
        {
          hEn: "2. One-time codes and sign-in verification",
          hBn: "২. ওয়ান-টাইম কোড ও সাইন-ইন যাচাই",
          items: [
            { en: "When you request an SMS or email OTP, our Cloudflare Worker sends the code through SMSGate (your mobile number and short English OTP text) or Resend (your email address and the code email). The Worker stores a hashed record of the code in Cloudflare KV for 5–10 minutes only, with rate-limit counters, and deletes it after successful verification.", bn: "আপনি SMS বা ইমেইল OTP চাইলে আমাদের Cloudflare Worker কোডটি পাঠায় SMSGate-এর মাধ্যমে (আপনার মোবাইল নম্বর ও ছোট ইংরেজি OTP লেখা) বা Resend-এর মাধ্যমে (আপনার ইমেইল ঠিকানা ও কোডের ইমেইল)। Worker কোডের একটি হ্যাশড রেকর্ড Cloudflare KV-তে মাত্র ৫–১০ মিনিট রাখে, রেট-লিমিট কাউন্টারসহ, আর যাচাই সফল হলেই মুছে ফেলে।" },
            { en: "If you choose Google sign-in in the Android app, Google shares your basic profile (name, email, profile picture and account ID) with our Worker to complete sign-in. After verification, a signed token is kept on your device.", bn: "Android অ্যাপে Google সাইন-ইন বেছে নিলে Google আপনার মৌলিক প্রোফাইল (নাম, ইমেইল, প্রোফাইল ছবি ও অ্যাকাউন্ট আইডি) আমাদের Worker-এর সাথে শেয়ার করে সাইন-ইন সম্পূর্ণ করতে। যাচাইয়ের পর একটি সই করা টোকেন আপনার ডিভাইসে রাখা হয়।" },
            { en: "SMS and email providers process the phone number/email and message as needed to deliver it; their own privacy policies apply. We do not use OTP contact details for marketing.", bn: "SMS ও ইমেইল প্রোভাইডার মেসেজ পৌঁছে দিতে প্রয়োজন অনুযায়ী নম্বর/ইমেইল ও লেখা প্রসেস করে; তাদের নিজস্ব প্রাইভেসি পলিসি প্রযোজ্য। OTP-র যোগাযোগের তথ্য আমরা মার্কেটিংয়ে ব্যবহার করি না।" },
          ],
        },
        {
          hEn: "3. Maps, routes and live rider location",
          hBn: "৩. ম্যাপ, রুট ও রাইডারের লাইভ লোকেশন",
          items: [
            { en: "Maps are drawn with MapLibre using OpenStreetMap map tiles; loading tiles shares your IP address and the viewed map area with OpenStreetMap tile servers. Road routes are requested from our Worker (the pickup and drop-off coordinates are sent to OpenRouteService, or OSRM as fallback) and cached for 7 days.", bn: "ম্যাপ আঁকা হয় MapLibre ও OpenStreetMap টাইল দিয়ে; টাইল লোড করলে আপনার IP ঠিকানা ও দেখা ম্যাপের এলাকা OpenStreetMap টাইল সার্ভারের সাথে শেয়ার হয়। রাস্তার রুট আমাদের Worker থেকে চাওয়া হয় (পিকআপ ও গন্তব্যের কোঅর্ডিনেট OpenRouteService-এ, ব্যর্থ হলে OSRM-এ পাঠানো হয়) এবং ৭ দিন ক্যাশ থাকে।" },
            { en: "When a rider chooses “Share live GPS” on the website rider portal, the phone's coordinates are stored in Cloudflare KV under the booking's tracking code for up to 1 hour (the last fix is overwritten every few seconds). Anyone who has the tracking code can see that location until it expires; do not share the code publicly.", bn: "রাইডার ওয়েবসাইটের রাইডার পোর্টালে “Share live GPS” দিলে ফোনের কোঅর্ডিনেট বুকিংয়ের ট্র্যাকিং কোডের নিচে Cloudflare KV-তে সর্বোচ্চ ১ ঘণ্টা রাখা হয় (কয়েক সেকেন্ড পরপর সর্বশেষ লোকেশন আগেরটি মুছে বসে)। ট্র্যাকিং কোড যার কাছে আছে সে মেয়াদ শেষ হওয়া পর্যন্ত এই লোকেশন দেখতে পারে; কোডটি প্রকাশ্যে শেয়ার করবেন না।" },
            { en: "The customer app itself does not request location, contacts, camera or files. The website only asks for browser location when you press “Share live GPS” on the rider portal.", bn: "কাস্টমার অ্যাপ নিজে থেকে লোকেশন, কনট্যাক্ট, ক্যামেরা বা ফাইল চায় না। ওয়েবসাইট কেবল রাইডার পোর্টালে “Share live GPS” চাপলে ব্রাউজারের লোকেশন চায়।" },
          ],
        },
        {
          hEn: "4. Payments",
          hBn: "৪. পেমেন্ট",
          items: [
            { en: "Cash on delivery is the only active payment method. Meera Wallet, bKash, Nagad and card/bank payments are disabled and marked “coming soon”; no card, mobile-wallet PIN or bank details are collected.", bn: "এখন শুধু ক্যাশ অন ডেলিভারি চালু। মীরা ওয়ালেট, বিকাশ, নগদ ও কার্ড/ব্যাংক পেমেন্ট বন্ধ আছে ও “শীঘ্রই আসছে” লেখা; কোনো কার্ড নম্বর, মোবাইল-ওয়ালেট পিন বা ব্যাংক তথ্য নেওয়া হয় না।" },
          ],
        },
        {
          hEn: "5. Sharing, tracking and advertising",
          hBn: "৫. শেয়ারিং, ট্র্যাকিং ও বিজ্ঞাপন",
          items: [
            { en: "We do not sell your personal data. The app has no advertising or third-party analytics SDKs, and the website sets no advertising or analytics cookies. We may disclose information if required by law.", bn: "আমরা আপনার ব্যক্তিগত তথ্য বিক্রি করি না। অ্যাপে কোনো বিজ্ঞাপন বা থার্ড-পার্টি অ্যানালিটিক্স SDK নেই, ওয়েবসাইটেও বিজ্ঞাপন বা অ্যানালিটিক্স কুকি বসে না। আইনগতভাবে বাধ্য হলে তথ্য প্রকাশ করা হতে পারে।" },
          ],
        },
        {
          hEn: "6. Retention and deleting your data",
          hBn: "৬. কতদিন রাখা ও তথ্য মুছে ফেলা",
          items: [
            { en: "Device data stays until you delete it: in the Android app use Settings → Delete account (or delete app data), on the website use the button on the Delete account page or clear this site's browser storage.", bn: "ডিভাইসের তথ্য আপনি নিজে না মোছা পর্যন্ত থাকে: Android অ্যাপে Settings → Delete account (বা অ্যাপ ডেটা মুছুন), ওয়েবসাইটে অ্যাকাউন্ট মুছে ফেলার পেজের বোতাম বা ব্রাউজারের এই সাইটের স্টোরেজ মুছে ফেলুন।" },
            { en: "On the server, OTP records expire within 5–10 minutes, tracking entries within 1 hour, route cache within 7 days and rate-limit counters within 24 hours. Email/SMS providers keep their own delivery logs under their policies; support emails stay in our support mailbox as long as needed to resolve the request.", bn: "সার্ভারে OTP রেকর্ড ৫–১০ মিনিটে, ট্র্যাকিং তথ্য ১ ঘণ্টায়, রুট ক্যাশ ৭ দিনে আর রেট-লিমিট কাউন্টার ২৪ ঘণ্টায় মেয়াদ শেষে মুছে যায়। ইমেইল/SMS প্রোভাইডার তাদের নীতি অনুযায়ী ডেলিভারি লগ রাখে; সাপোর্ট ইমেইল অনুরোধ নিষ্পত্তির জন্য যতদিন দরকার ততদিন আমাদের মেইলবক্সে থাকে।" },
          ],
        },
        {
          hEn: "7. Security, children and changes",
          hBn: "৭. নিরাপত্তা, শিশু ও পরিবর্তন",
          items: [
            { en: "Passwords are hashed and never stored in plain text; provider secrets live only in server environment variables. No method is completely secure, so never share your password, recovery code or OTP with anyone.", bn: "পাসওয়ার্ড হ্যাশ করে রাখা হয়, সরাসরি লেখা থাকে না; প্রোভাইডারের সিক্রেট শুধু সার্ভারের এনভায়রনমেন্ট ভ্যারিয়েবলে থাকে। কোনো পদ্ধতিই শতভাগ নিরাপদ নয়, তাই পাসওয়ার্ড, রিকভারি কোড বা OTP কারও সাথে শেয়ার করবেন না।" },
            { en: "Meera Foodi is not directed to children under 13. If we change this policy, the updated version will be posted on this page with a new date.", bn: "মীরা ফুডি ১৩ বছরের কম বয়সীদের জন্য নয়। নীতি বদলালে হালনাগাদ সংস্করণ নতুন তারিখসহ এই পেজেই দেওয়া হবে।" },
          ],
        },
      ]}
    />
  );
}
