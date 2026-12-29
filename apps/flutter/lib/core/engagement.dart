/// Server-backed in-app notifications (device inbox) and support tickets.
///
/// Notifications are filed by the Worker against a random device key stored
/// on this phone; they are not location/phone based. Support tickets are
/// identified by their `ST-XXXXXXXXXX` id (which acts as the capability).
class MfAppNotification {
  const MfAppNotification({
    required this.id,
    required this.kind,
    required this.ref,
    required this.title,
    required this.titleBn,
    required this.body,
    required this.bodyBn,
    required this.at,
  });

  final String id;
  final String kind;
  final String ref;
  final String title;
  final String titleBn;
  final String body;
  final String bodyBn;
  final int at;

  String titleOf(bool isBn) => isBn ? (titleBn.isNotEmpty ? titleBn : title) : title;
  String bodyOf(bool isBn) => isBn ? (bodyBn.isNotEmpty ? bodyBn : body) : body;

  factory MfAppNotification.fromJson(Map<String, dynamic> j) => MfAppNotification(
        id: (j['id'] ?? '').toString(),
        kind: (j['kind'] ?? 'update').toString(),
        ref: (j['ref'] ?? '').toString(),
        title: (j['title'] ?? 'Meera Foodi').toString(),
        titleBn: (j['titleBn'] ?? '').toString(),
        body: (j['body'] ?? '').toString(),
        bodyBn: (j['bodyBn'] ?? '').toString(),
        at: (j['at'] as num?)?.toInt() ?? 0,
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'kind': kind,
        'ref': ref,
        'title': title,
        'titleBn': titleBn,
        'body': body,
        'bodyBn': bodyBn,
        'at': at,
      };
}

class MfTicketMessage {
  const MfTicketMessage({required this.at, required this.by, required this.message, this.status = ''});

  final int at;
  final String by;
  final String message;
  final String status;

  bool get fromCustomer => by == 'customer';

  factory MfTicketMessage.fromJson(Map<String, dynamic> j) => MfTicketMessage(
        at: (j['at'] as num?)?.toInt() ?? 0,
        by: (j['by'] ?? '').toString(),
        message: (j['message'] ?? '').toString(),
        status: (j['status'] ?? '').toString(),
      );

  Map<String, dynamic> toJson() => {'at': at, 'by': by, 'message': message, 'status': status};
}

class MfSupportTicket {
  const MfSupportTicket({
    required this.id,
    required this.status,
    required this.subject,
    required this.orderId,
    required this.createdAt,
    required this.updatedAt,
    required this.history,
  });

  final String id;
  final String status;
  final String subject;
  final String orderId;
  final int createdAt;
  final int updatedAt;
  final List<MfTicketMessage> history;

  bool get isResolved => status == 'resolved';

  factory MfSupportTicket.fromJson(Map<String, dynamic> j) {
    final history = <MfTicketMessage>[];
    final raw = j['history'];
    if (raw is List) {
      for (final item in raw) {
        if (item is Map) history.add(MfTicketMessage.fromJson(item.cast<String, dynamic>()));
      }
    }
    return MfSupportTicket(
      id: (j['id'] ?? '').toString(),
      status: (j['status'] ?? 'open').toString(),
      subject: (j['subject'] ?? '').toString(),
      orderId: (j['orderId'] ?? '').toString(),
      createdAt: (j['createdAt'] as num?)?.toInt() ?? 0,
      updatedAt: (j['updatedAt'] as num?)?.toInt() ?? 0,
      history: history,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'status': status,
        'subject': subject,
        'orderId': orderId,
        'createdAt': createdAt,
        'updatedAt': updatedAt,
        'history': history.map((h) => h.toJson()).toList(),
      };
}
