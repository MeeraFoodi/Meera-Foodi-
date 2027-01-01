/// Customer profile + admin-approved profile change request models.
///
/// The Worker stores the approved profile and the latest change request;
/// nothing a customer edits takes effect until an admin approves it.
class MfProfileRequest {
  const MfProfileRequest({
    required this.id,
    required this.status,
    this.changes = const <String, String>{},
    this.requestedAt = 0,
    this.decidedAt = 0,
    this.note = '',
  });

  final String id;
  final String status; // pending | approved | rejected
  final Map<String, String> changes;
  final int requestedAt;
  final int decidedAt;
  final String note;

  bool get isPending => status == 'pending';
  bool get isApproved => status == 'approved';
  bool get isRejected => status == 'rejected';

  static MfProfileRequest? tryParse(Object? raw) {
    if (raw is! Map) return null;
    final j = raw.cast<String, dynamic>();
    final id = (j['id'] ?? '').toString();
    if (id.isEmpty) return null;
    final out = <String, String>{};
    final c = j['changes'];
    if (c is Map) {
      c.forEach((key, value) {
        if (value == null) return;
        out[key.toString()] = value.toString();
      });
    }
    return MfProfileRequest(
      id: id,
      status: (j['status'] ?? 'pending').toString(),
      changes: out,
      requestedAt: (j['requestedAt'] as num?)?.toInt() ?? 0,
      decidedAt: (j['decidedAt'] as num?)?.toInt() ?? 0,
      note: (j['note'] ?? '').toString(),
    );
  }
}

/// Approved customer profile returned by `GET /v1/customer/profile`.
class MfCustomerProfile {
  const MfCustomerProfile({
    this.name = '',
    this.email = '',
    this.phone = '',
    this.updatedAt = 0,
    this.request,
  });

  final String name;
  final String email;
  final String phone;
  final int updatedAt;
  final MfProfileRequest? request;

  static MfCustomerProfile fromJson(Map<String, dynamic> json) {
    final p = json['profile'] is Map ? (json['profile'] as Map).cast<String, dynamic>() : const <String, dynamic>{};
    return MfCustomerProfile(
      name: (p['name'] ?? '').toString(),
      email: (p['email'] ?? '').toString(),
      phone: (p['phone'] ?? '').toString(),
      updatedAt: (p['updatedAt'] as num?)?.toInt() ?? 0,
      request: MfProfileRequest.tryParse(json['request']),
    );
  }
}
