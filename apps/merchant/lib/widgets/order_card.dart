import 'package:flutter/material.dart';
import 'package:meera_ui/meera_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/models.dart';
import '../core/theme.dart';
import '../core/ui.dart';
import 'common.dart';

/// Order card shared by the dashboard's recent list and the Orders tab.
/// Shows the items, cash-on-delivery totals and customer/rider contact, and
/// (when [detailed] is true) the merchant workflow buttons:
/// accept → preparing → ready, or reject with a reason.
class OrderCard extends StatefulWidget {
  const OrderCard({super.key, required this.order, this.detailed = true, this.onTap});

  final MfOrder order;
  final bool detailed;
  final VoidCallback? onTap;

  @override
  State<OrderCard> createState() => _OrderCardState();
}

class _OrderCardState extends State<OrderCard> {
  String? _busyAction;

  MfOrder get o => widget.order;

  Future<void> _act(String action, {String reason = ''}) async {
    if (_busyAction != null) return;
    final state = AppScope.read(context);
    final ws = WorkspaceScope.of(context);
    setState(() => _busyAction = action);
    try {
      await ws.orderAction(o.id, action, reason: reason);
      if (!mounted) return;
      setState(() => _busyAction = null);
      showMfToast(context, state.t('orderActionDone'), tone: MfToastTone.success);
    } on MerchantApiException catch (e) {
      if (!mounted) return;
      setState(() => _busyAction = null);
      if (e.isAuthError) return;
      showMfToast(
        context,
        e.code == 'reason_required' ? state.t('orderReasonRequired') : merchantErrorText(state, e),
        tone: MfToastTone.error,
      );
    } catch (_) {
      if (!mounted) return;
      setState(() => _busyAction = null);
      showMfToast(context, state.t('orderActionFailed'), tone: MfToastTone.error);
    }
  }

  Future<String?> _askRejectReason() async {
    final state = AppScope.read(context);
    final ctrl = TextEditingController();
    String? error;
    final result = await showMfSheet<String>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheet) => Padding(
          padding: EdgeInsets.fromLTRB(16, 2, 16, 16 + MediaQuery.viewInsetsOf(ctx).bottom),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              MfSheetHeader(title: state.t('orderRejectTitle'), onClose: () => Navigator.pop(ctx)),
              const SizedBox(height: 6),
              MfTextField(
                controller: ctrl,
                label: state.t('orderRejectReasonLabel'),
                hint: state.t('orderRejectReasonHint'),
                prefixIcon: Icons.edit_note_rounded,
                maxLines: 2,
                maxLength: 200,
                autofocus: true,
                textCapitalization: TextCapitalization.sentences,
                onChanged: (_) {
                  if (error != null) setSheet(() => error = null);
                },
              ),
              if (error != null) ...[
                const SizedBox(height: 8),
                Text(error!, style: ctx.mfText.bodySmall?.copyWith(color: MfColors.danger)),
              ],
              const SizedBox(height: 14),
              MfButton(
                label: state.t('orderRejectConfirm'),
                icon: Icons.cancel_outlined,
                variant: MfButtonVariant.danger,
                onPressed: () {
                  final text = ctrl.text.trim();
                  if (text.length < 2) {
                    setSheet(() => error = state.t('orderReasonRequired'));
                    return;
                  }
                  Navigator.pop(ctx, text);
                },
              ),
            ],
          ),
        ),
      ),
    );
    ctrl.dispose();
    return result;
  }

  Future<void> _reject() async {
    final reason = await _askRejectReason();
    if (reason == null || !mounted) return;
    await _act('reject', reason: reason);
  }

  Future<void> _call(String raw) async {
    final state = AppScope.read(context);
    final phone = raw.replaceAll(RegExp(r'[^\d+]'), '');
    if (phone.isEmpty) return;
    var ok = false;
    try {
      ok = await launchUrl(Uri(scheme: 'tel', path: phone));
    } catch (_) {
      ok = false;
    }
    if (!ok && mounted) showMfToast(context, state.t('orderCallFailed'), tone: MfToastTone.error);
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final isBn = state.isBn;
    final dark = context.isDark;
    final detailed = widget.detailed;
    final terminal = o.isTerminal;
    final ms = o.merchantStatus;
    final rejected = ms == 'rejected' || o.isCancelled;
    final progress = orderProgressText(state, o);

    final card = MfSectionCard(
      onTap: widget.onTap,
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(
                  color: MerchantColors.primary.withValues(alpha: dark ? 0.24 : 0.10),
                  borderRadius: BorderRadius.circular(11),
                ),
                child: Icon(serviceIcon(o.service), size: 20, color: MerchantColors.primary),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '#${o.id}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.titleSmall?.copyWith(fontWeight: FontWeight.w800, fontSize: 14),
                    ),
                    const SizedBox(height: 1),
                    Text(
                      dateTimeFor(isBn, o.createdAt, short: true),
                      style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfMuted),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  MfPill(label: orderStatusText(state, o), tone: orderTone(o)),
                  if (progress.isNotEmpty && progress != orderStatusText(state, o)) ...[
                    const SizedBox(height: 3),
                    Text(
                      progress,
                      style: context.mfText.bodySmall?.copyWith(fontSize: 11, color: context.mfMuted),
                    ),
                  ],
                ],
              ),
            ],
          ),
          const SizedBox(height: 10),
          Divider(height: 1, color: context.mfLine),
          const SizedBox(height: 8),
          for (final it in o.items)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 3),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    constraints: const BoxConstraints(minWidth: 26),
                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                    decoration: BoxDecoration(
                      color: context.mfSurface2,
                      borderRadius: BorderRadius.circular(7),
                      border: Border.all(color: context.mfLine),
                    ),
                    child: Text(
                      '×${digitsFor(isBn, it.qty)}',
                      textAlign: TextAlign.center,
                      style: context.mfText.labelSmall?.copyWith(fontSize: 11.5, fontWeight: FontWeight.w700, color: context.mfInkSoft),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          it.name(isBn),
                          style: context.mfText.bodyMedium?.copyWith(fontSize: 13.5, fontWeight: FontWeight.w600, height: 1.35),
                        ),
                        if (it.variant(isBn).isNotEmpty)
                          Text(
                            it.variant(isBn),
                            style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfMuted),
                          ),
                      ],
                    ),
                  ),
                  if (it.lineTotal > 0) ...[
                    const SizedBox(width: 8),
                    Text(
                      moneyFor(isBn, it.lineTotal),
                      style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, fontWeight: FontWeight.w600, color: context.mfInkSoft),
                    ),
                  ],
                ],
              ),
            ),
          if (o.items.isEmpty)
            Text(
              '${state.t('orderItems')}: ${digitsFor(isBn, o.itemCount)}',
              style: context.mfText.bodySmall?.copyWith(color: context.mfMuted),
            ),
          const SizedBox(height: 8),
          Divider(height: 1, color: context.mfLine),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: Text(
                  state.t('orderTotal'),
                  style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, color: context.mfInkSoft, fontWeight: FontWeight.w600),
                ),
              ),
              Text(
                moneyFor(isBn, o.total),
                style: context.mfText.titleSmall?.copyWith(fontSize: 15, fontWeight: FontWeight.w800),
              ),
            ],
          ),
          if (o.discount > 0)
            Padding(
              padding: const EdgeInsets.only(top: 3),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      '${state.t('orderSubtotal')} ${moneyFor(isBn, o.subtotal)} · ${state.t('orderDiscount')} ${moneyFor(isBn, o.discount)}'
                      '${o.couponCode.isEmpty ? '' : ' (${o.couponCode})'}',
                      style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfMuted),
                    ),
                  ),
                ],
              ),
            ),
          if (detailed) ...[
            if (o.customerName.isNotEmpty || o.customerPhone.isNotEmpty) ...[
              const SizedBox(height: 8),
              Row(
                children: [
                  Icon(Icons.person_outline_rounded, size: 17, color: context.mfMuted),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      [
                        o.customerName.isEmpty ? state.t('orderCustomer') : o.customerName,
                        if (o.customerPhone.isNotEmpty) digitsFor(isBn, displayPhone(o.customerPhone)),
                      ].join(' · '),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, color: context.mfInkSoft, fontWeight: FontWeight.w500),
                    ),
                  ),
                  if (o.customerPhone.isNotEmpty)
                    _CallButton(label: state.t('orderCall'), onTap: () => _call(o.customerPhone)),
                ],
              ),
            ],
            if (o.dropLabel.isNotEmpty) ...[
              const SizedBox(height: 6),
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Padding(
                    padding: const EdgeInsets.only(top: 1),
                    child: Icon(Icons.location_on_outlined, size: 17, color: context.mfMuted),
                  ),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      o.dropLabel,
                      style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, color: context.mfInkSoft, height: 1.4),
                    ),
                  ),
                ],
              ),
            ],
            if (o.note.isNotEmpty) ...[
              const SizedBox(height: 6),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
                decoration: BoxDecoration(
                  color: context.mfSurface2,
                  borderRadius: BorderRadius.circular(MfRadii.s),
                  border: Border.all(color: context.mfLine),
                ),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Padding(
                      padding: const EdgeInsets.only(top: 1),
                      child: Icon(Icons.sticky_note_2_outlined, size: 15, color: context.mfMuted),
                    ),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Text(
                        '${state.t('orderNote')}: ${o.note}',
                        style: context.mfText.bodySmall?.copyWith(fontSize: 12, color: context.mfInkSoft, height: 1.4),
                      ),
                    ),
                  ],
                ),
              ),
            ],
            if (o.merchantStatus != 'new' && o.riderName.isNotEmpty && !rejected) ...[
              const SizedBox(height: 6),
              Row(
                children: [
                  Icon(Icons.two_wheeler_rounded, size: 17, color: context.mfMuted),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      '${state.t('orderRider')}: ${o.riderName}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, color: context.mfInkSoft, fontWeight: FontWeight.w500),
                    ),
                  ),
                  if (o.riderPhone.isNotEmpty)
                    _CallButton(label: state.t('orderCall'), onTap: () => _call(o.riderPhone)),
                ],
              ),
            ],
            if (o.merchantRejectReason.isNotEmpty) ...[
              const SizedBox(height: 8),
              Text(
                state.t('productRejectReason', args: {'r': o.merchantRejectReason}),
                style: context.mfText.bodySmall?.copyWith(fontSize: 12, color: MfColors.red, height: 1.4),
              ),
            ],
          ],
          if (detailed && !terminal) ...[
            if (ms == 'new') ...[
              const SizedBox(height: 10),
              MfNotice(icon: Icons.notifications_active_outlined, message: state.t('orderPendingMsg')),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: MfButton(
                      label: state.t('orderReject'),
                      variant: MfButtonVariant.outline,
                      foreground: MfColors.red,
                      size: MfButtonSize.sm,
                      loading: _busyAction == 'reject',
                      onPressed: _busyAction == null ? _reject : null,
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    flex: 2,
                    child: MfButton(
                      label: state.t('orderAccept'),
                      icon: Icons.check_circle_outline_rounded,
                      size: MfButtonSize.sm,
                      loading: _busyAction == 'accept',
                      onPressed: _busyAction == null ? () => _act('accept') : null,
                    ),
                  ),
                ],
              ),
            ] else if (ms == 'accepted') ...[
              const SizedBox(height: 10),
              Row(
                children: [
                  if (o.status != 'picked_up') ...[
                    Expanded(
                      child: MfButton(
                        label: state.t('orderReject'),
                        variant: MfButtonVariant.outline,
                        foreground: MfColors.red,
                        size: MfButtonSize.sm,
                        loading: _busyAction == 'reject',
                        onPressed: _busyAction == null ? _reject : null,
                      ),
                    ),
                    const SizedBox(width: 10),
                  ],
                  Expanded(
                    flex: 2,
                    child: MfButton(
                      label: state.t('orderStartPreparing'),
                      icon: Icons.soup_kitchen_outlined,
                      size: MfButtonSize.sm,
                      loading: _busyAction == 'preparing',
                      onPressed: _busyAction == null ? () => _act('preparing') : null,
                    ),
                  ),
                ],
              ),
            ] else if (ms == 'preparing') ...[
              const SizedBox(height: 10),
              Row(
                children: [
                  if (o.status != 'picked_up') ...[
                    Expanded(
                      child: MfButton(
                        label: state.t('orderReject'),
                        variant: MfButtonVariant.outline,
                        foreground: MfColors.red,
                        size: MfButtonSize.sm,
                        loading: _busyAction == 'reject',
                        onPressed: _busyAction == null ? _reject : null,
                      ),
                    ),
                    const SizedBox(width: 10),
                  ],
                  Expanded(
                    flex: 2,
                    child: MfButton(
                      label: state.t('orderMarkReady'),
                      icon: Icons.inventory_2_outlined,
                      color: MfColors.success,
                      size: MfButtonSize.sm,
                      loading: _busyAction == 'ready',
                      onPressed: _busyAction == null ? () => _act('ready') : null,
                    ),
                  ),
                ],
              ),
            ] else if (ms == 'ready') ...[
              const SizedBox(height: 10),
              MfNotice(
                icon: Icons.check_circle_outline_rounded,
                message: state.t('orderStatusReady'),
                color: MfColors.success,
              ),
            ],
          ],
        ],
      ),
    );
    return card;
  }
}

class _CallButton extends StatelessWidget {
  const _CallButton({required this.label, required this.onTap});

  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: MfColors.success.withValues(alpha: context.isDark ? 0.22 : 0.10),
      shape: const StadiumBorder(),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.call_rounded, size: 14, color: MfColors.success),
              const SizedBox(width: 4),
              Text(
                label,
                style: context.mfText.labelSmall?.copyWith(fontSize: 11.5, fontWeight: FontWeight.w700, color: MfColors.success),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
