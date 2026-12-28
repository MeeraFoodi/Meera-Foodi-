import type { Metadata } from "next";
import PartnerPortal from "@/components/PartnerPortal";

export const metadata: Metadata = {
  title: "Merchant partner portal",
  description:
    "Bring your shop to Meera Foodi. Apply with NID, shop photos and payout account, see commission upfront, add products with photos and track approval.",
};

export default function MerchantPage() {
  return <PartnerPortal kind="merchant" />;
}
