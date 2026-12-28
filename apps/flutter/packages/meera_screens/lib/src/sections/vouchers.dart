import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:meera_ui/meera_ui.dart';

import '../context.dart';
import '../models.dart';

/// Vertical list of coupon tickets.
///
/// `data.items[]` = { code, title, desc, emoji, c1, c2, min, action }.
class MfVoucherListSection extends StatelessWidget {
  const MfVoucherListSection({super.key, required this.spec, required this.ctx});

  final MfSectionSpec spec;
  final MfSectionContext ctx;

  @override
  Widget build(BuildContext context) {
    final items = mfAsMapList(spec.data['items']);
    if (items.isEmpty) {
      return Padding(
        padding: EdgeInsets.fromLTRB(
          ctx.pagePadding,
          spec.appearance.paddingTop + 16,
          ctx.pagePadding,
          spec.appearance.paddingBottom,
        ),
        child: MfComingSoon(
          title: ctx.text('offersEmptyTitle'),
          message: ctx.text('offersEmptyMsg'),
          icon: Icons.local_offer_rounded,
          accent: MfColors.red,
        ),
      );
    }
    return Padding(
      padding: EdgeInsets.fromLTRB(
        ctx.pagePadding,
        spec.appearance.paddingTop + 4,
        ctx.pagePadding,
        spec.appearance.paddingBottom,
      ),
      child: Column(
        children: [
          for (var i = 0; i < items.length; i++) ...[
            if (i > 0) const SizedBox(height: 14),
            _VoucherCard(item: items[i], ctx: ctx),
          ],
          const SizedBox(height: 16),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(Icons.info_outline_rounded, size: 16, color: ctx.isBn ? MfColors.muted : MfColors.muted),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  ctx.text('offersNote'),
                  style: Theme.of(context).textTheme.bodySmall?.copyWith(fontSize: 12, height: 1.45),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _VoucherCard extends StatelessWidget {
  const _VoucherCard({required this.item, required this.ctx});

  final Map<String, dynamic> item;
  final MfSectionContext ctx;

  @override
  Widget build(BuildContext context) {
    final c1 = mfHexColor(item['c1']?.toString()) ?? MfColors.brand;
    final c2 = mfHexColor(item['c2']?.toString()) ?? MfColors.amber;
    final code = mfAsString(item['code']);
    final title = ctx.resolve(item['title']);
    final desc = ctx.resolve(item['desc']);
    final emoji = item['emoji']?.toString() ?? '🎟️';
    final min = item['min'];
    final action = MfActionSpec.fromJson(mfAsMap(item['action']));

    return MfTicketCard(
      notchAt: 0.6,
      padding: EdgeInsets.zero,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(MfRadii.l),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            SizedBox(
              height: 100,
              child: Row(
                children: [
                  Container(
                    width: 92,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.topLeft,
                        end: Alignment.bottomRight,
                        colors: [c1, c2],
                      ),
                    ),
                    child: Text(emoji, style: const TextStyle(fontSize: 44, height: 1.1)),
                  ),
                  Expanded(
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(14, 10, 14, 10),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Text(
                            title,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: context.mfText.titleMedium?.copyWith(
                              fontSize: 15,
                              fontWeight: FontWeight.w700,
                              height: 1.25,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Expanded(
                            child: Text(
                              desc,
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                              style: context.mfText.bodySmall?.copyWith(
                                fontSize: 12,
                                height: 1.35,
                                color: context.mfInkSoft,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
            SizedBox(
              height: 66,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 10, 12, 10),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Text(
                            min is num ? '${ctx.text('minSpend')} ${ctx.money(min)}' : ctx.text('couponCode'),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: context.mfText.labelSmall?.copyWith(fontSize: 11),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            code,
                            style: TextStyle(
                              fontFamily: MfTheme.fontDisplay,
                              fontSize: 16,
                              fontWeight: FontWeight.w700,
                              letterSpacing: 1.2,
                              color: c1,
                              height: 1.2,
                            ),
                          ),
                        ],
                      ),
                    ),
                    MfButton(
                      label: ctx.text('copyCode'),
                      icon: Icons.copy_rounded,
                      size: MfButtonSize.sm,
                      expanded: false,
                      onPressed: () {
                        Clipboard.setData(ClipboardData(text: code));
                        showMfToast(context, ctx.text('codeCopied'), tone: MfToastTone.success);
                        if (!action.isNone) ctx.onAction(action);
                      },
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
