"use client";

import Link from "next/link";
import { useApp } from "@/lib/store";
import { pick } from "@/lib/hooks";
import { LegalPage } from "@/components/LegalPage";

export default function ContactPage() {
  const { state } = useApp();
  const locale = state.locale;
  const t = (en: string, bn: string) => pick(locale, en, bn);

  return (
    <LegalPage
      eyebrowEn="Contact"
      eyebrowBn="যোগাযোগ"
      titleEn="Contact Meera Foodi"
      titleBn="মীরা ফুডির সাথে যোগাযোগ"
      introEn="Questions, order problems or partner enquiries — our team is here to help."
      introBn="প্রশ্ন, অর্ডারের সমস্যা বা পার্টনার সংক্রান্ত বিষয় — আমাদের টিম আপনাকে সাহায্য করতে প্রস্তুত।"
      sections={[
        {
          hEn: "Customer support",
          hBn: "কাস্টমার সাপোর্ট",
          items: [
            { en: "Email: support@meerafoodi.xyz — we usually reply within one working day. Include your order/ride number and the mobile number used for the booking.", bn: "ইমেইল: support@meerafoodi.xyz — সাধারণত এক কর্মদিবসের মধ্যে উত্তর দিই। অর্ডার/রাইড নম্বর আর বুকিংয়ে ব্যবহৃত মোবাইল নম্বর উল্লেখ করুন।" },
            { en: "Phone: +880 1700-000000 (Saturday–Thursday, 9:00am–9:00pm Bangladesh time). For an ongoing delivery, please use in-app support first.", bn: "ফোন: +880 1700-000000 (শনিবার–বৃহস্পতিবার, সকাল ৯টা–রাত ৯টা বাংলাদেশ সময়)। চলমান ডেলিভারির জন্য আগে অ্যাপের সহায়তা নিন।" },
          ],
        },
        {
          hEn: "Merchants and riders",
          hBn: "মার্চেন্ট ও রাইডার",
          items: [
            { en: "Restaurants, shops and riders can apply after logging in. Approved partners open their portal on this website: /merchant for shops, /rider for riders.", bn: "রেস্টুরেন্ট, দোকান ও রাইডাররা লগইন করে আবেদন করতে পারেন। অনুমোদনের পর এই ওয়েবসাইটেই পোর্টাল খোলে: দোকানের জন্য /merchant, রাইডারের জন্য /rider।" },
            { en: "Partner enquiries: partners@meerafoodi.xyz.", bn: "পার্টনার সংক্রান্ত যোগাযোগ: partners@meerafoodi.xyz।" },
          ],
        },
        {
          hEn: "Security and privacy requests",
          hBn: "নিরাপত্তা ও গোপনীয়তা সংক্রান্ত অনুরোধ",
          items: [
            { en: "To report a security issue or ask about your data, write to support@meerafoodi.xyz with the subject “Privacy”. See the Privacy Policy and the Delete account page for how data is handled.", bn: "নিরাপত্তা সমস্যা জানাতে বা আপনার তথ্য নিয়ে জানতে support@meerafoodi.xyz-এ “Privacy” বিষয়সহ লিখুন। তথ্য কীভাবে সামলানো হয় তা Privacy Policy ও অ্যাকাউন্ট মুছে ফেলার পেজে দেখুন।" },
          ],
        },
      ]}
    >
      <section className="card">
        <div className="row-wrap">
          <a href="mailto:support@meerafoodi.xyz" className="btn btn-primary">✉️ support@meerafoodi.xyz</a>
          <a href="tel:+8801700000000" className="btn">📞 +880 1700-000000</a>
          <Link href="/help/" className="btn">{t("Help & FAQ", "সহায়তা ও প্রশ্নোত্তর")}</Link>
        </div>
      </section>
    </LegalPage>
  );
}
