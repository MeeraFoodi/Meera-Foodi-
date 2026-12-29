import type { Metadata } from "next";
import PartnerPortal from "@/components/PartnerPortal";

export const metadata: Metadata = {
  title: "Rider partner portal",
  description:
    "Apply to ride, deliver and send parcels with Meera Foodi, or log in to your approved rider portal to download the Meera Foodi Rider Android app. See the commission and fee schedule upfront, upload NID/licence/vehicle photos and track approval.",
};

export default function RiderPage() {
  return <PartnerPortal kind="rider" />;
}
