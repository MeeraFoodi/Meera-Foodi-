/// Service areas accepted by the merchant application API (same IDs as the
/// website partner portal `PARTNER_AREAS`).
class MfPartnerArea {
  const MfPartnerArea({required this.id, required this.en, required this.bn});

  final String id;
  final String en;
  final String bn;

  String label(bool isBn) => isBn ? bn : en;
}

const List<MfPartnerArea> kPartnerAreas = [
  MfPartnerArea(id: 'dhanmondi', en: 'Dhanmondi', bn: 'ধানমন্ডি'),
  MfPartnerArea(id: 'mohammadpur', en: 'Mohammadpur', bn: 'মোহাম্মদপুর'),
  MfPartnerArea(id: 'kalabagan', en: 'Kalabagan', bn: 'কলাবাগান'),
  MfPartnerArea(id: 'jigatola', en: 'Jigatola', bn: 'জিগাতলা'),
  MfPartnerArea(id: 'gulshan', en: 'Gulshan', bn: 'গুলশান'),
  MfPartnerArea(id: 'banani', en: 'Banani', bn: 'বনানী'),
  MfPartnerArea(id: 'uttara', en: 'Uttara', bn: 'উত্তরা'),
  MfPartnerArea(id: 'mirpur', en: 'Mirpur', bn: 'মিরপুর'),
  MfPartnerArea(id: 'badda', en: 'Badda', bn: 'বাড্ডা'),
  MfPartnerArea(id: 'rampura', en: 'Rampura', bn: 'রামপুরা'),
  MfPartnerArea(id: 'motijheel', en: 'Motijheel', bn: 'মতিঝিল'),
  MfPartnerArea(id: 'old-dhaka', en: 'Old Dhaka', bn: 'পুরান ঢাকা'),
  MfPartnerArea(id: 'khilgaon', en: 'Khilgaon', bn: 'খিলগাঁও'),
  MfPartnerArea(id: 'shyamoli', en: 'Shyamoli', bn: 'শ্যামলী'),
  MfPartnerArea(id: 'bashundhara', en: 'Bashundhara', bn: 'বসুন্ধরা'),
];

MfPartnerArea? partnerAreaById(String id) {
  for (final a in kPartnerAreas) {
    if (a.id == id) return a;
  }
  return null;
}

String areaLabelFor(bool isBn, String id) {
  final a = partnerAreaById(id);
  if (a != null) return a.label(isBn);
  return id;
}
