import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/app_state.dart';
import '../core/booking.dart';
import '../core/nav.dart';
import '../core/order.dart';
import '../core/place.dart';
import '../core/ui.dart';
import '../screens/map_pick_screen.dart';
import 'area_picker.dart';
import 'booking_parts.dart' show mfNormalizeBdPhone;

/// Accent colour for an order service (food brand, grocery green, custom violet).
Color mfOrderAccent(String service) => switch (service) {
      'grocery' => MfColors.grocery,
      'shop' => MfColors.custom,
      'custom' => MfColors.custom,
      'pharmacy' => MfColors.skyBlue,
      _ => MfColors.brand,
    };

/// Icon for an order service.
IconData mfOrderIcon(String service) => switch (service) {
      'grocery' => Icons.local_grocery_store_rounded,
      'shop' => Icons.shopping_bag_rounded,
      'custom' => Icons.edit_note_rounded,
      'pharmacy' => Icons.medication_rounded,
      _ => Icons.restaurant_rounded,
    };

/// Localised status headline for an order.
String mfOrderStatusText(AppState state, MfOrder o) {
  if (o.isCustom) {
    switch (o.status) {
      case 'searching':
        return state.t('customStatusSearching');
      case 'accepted':
        return state.t('customStatusAccepted');
      case 'arrived':
        return state.t('customStatusArrived');
      case 'picked_up':
        return state.t('customStatusPickedUp');
      case 'delivered':
        return state.t('customStatusDelivered');
      case 'cancelled':
        return state.t('customStatusCancelled');
      case 'expired':
        return state.t('customStatusExpired');
      default:
        return o.status;
    }
  }
  if (o.status == 'cancelled' && !o.isCustom && o.isMerchantRejected) {
    return state.t('orderStatusMerchantRejected');
  }
  switch (o.status) {
    case 'searching':
      return state.t('orderStatusSearching');
    case 'accepted':
      return state.t('orderStatusAccepted');
    case 'arrived':
      return state.t('orderStatusArrived');
    case 'picked_up':
      return state.t('orderStatusPickedUp');
    case 'delivered':
      return state.t('orderStatusDelivered');
    case 'cancelled':
      return state.t('orderStatusCancelled');
    case 'expired':
      return state.t('orderStatusExpired');
    default:
      return o.status;
  }
}

/// Customer-facing preparation hint from the merchant portal's order stage
/// (`new`/`accepted`/`preparing`/`ready`). Empty for Custom Orders and once
/// the rider has picked the order up.
String mfOrderMerchantHint(AppState state, MfOrder o) {
  if (o.isCustom || !o.isActive) return '';
  if (o.status == 'picked_up') return '';
  switch (o.merchantStatus) {
    case 'new':
      return state.t('orderMerchantNew');
    case 'accepted':
      return state.t('orderMerchantAccepted');
    case 'preparing':
      return state.t('orderMerchantPreparing');
    case 'ready':
      return state.t('orderMerchantReady');
    default:
      return '';
  }
}

/// Localised message for a failed order call.
String mfOrderErrorText(AppState state, Object error) {
  if (error is ApiException) {
    switch (error.code) {
      case 'network':
        return state.t('networkError');
      case 'not_found':
        return state.t('orderNotFound');
      case 'invalid_items':
      case 'invalid_item_name':
      case 'invalid_qty':
      case 'invalid_price':
        return state.t('customInvalidItems');
      case 'invalid_item_image':
        return state.t('customInvalidItemImage');
      case 'order_too_large':
        return state.t('customOrderTooLarge');
      case 'invalid_extra':
        return state.t('customOrderFailed');
      case 'already_finished':
      case 'invalid_status':
      case 'not_available':
      case 'invalid_otp':
      case 'already_rated':
      case 'not_completed':
        return state.t('orderConflict');
      case 'already_reviewed':
        return state.t('orderReviewAlready');
      case 'invalid_rating':
        return state.t('orderReviewStarsRequired');
      case 'invalid_review_text':
        return state.t('orderReviewTextRequired');
      case 'invalid_item':
        return state.t('orderReviewAlready');
      case 'order_picked_up':
        return state.t('orderPickedUpConflict');
      case 'invalid_customer_name':
        return state.t('bookingNameRequired');
      case 'invalid_phone':
        return state.t('invalidPhone');
      case 'invalid_coupon':
        return state.t('couponInvalid');
      case 'coupon_min_order':
        return state.t('couponMinOrder');
      case 'store_paused':
        return state.t('orderStorePaused');
      case 'out_of_stock':
        return state.t('orderStockConflict');
      case 'rate_limited':
      case 'too_many_attempts':
        return state.t('rateLimited');
      default:
        return state.t('orderFailed');
    }
  }
  return state.t('orderFailed');
}

/// Localised message for a failed public product review load.
String mfReviewLoadError(AppState state, ApiException error) {
  if (error.code == 'network') return state.t('networkError');
  return state.t('orderFailed');
}

/// Confirm sheet shown before cancelling an order that has not been picked up.
Future<bool> showMfCancelOrderConfirm(BuildContext context, {required Color accent}) async {
  final state = AppScope.read(context);
  final ok = await showMfSheet<bool>(
    context: context,
    builder: (sheetCtx) => Padding(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          MfSheetHeader(title: state.t('orderCancelTitle'), onClose: () => Navigator.of(sheetCtx).pop(false)),
          const SizedBox(height: 4),
          Text(
            state.t('orderCancelMsg'),
            style: context.mfText.bodyMedium?.copyWith(color: context.mfInkSoft),
          ),
          const SizedBox(height: 16),
          MfButton(
            label: state.t('orderKeepOrder'),
            variant: MfButtonVariant.soft,
            onPressed: () => Navigator.of(sheetCtx).pop(false),
          ),
          const SizedBox(height: 8),
          MfButton(
            label: state.t('orderCancelAction'),
            icon: Icons.close_rounded,
            color: MfColors.danger,
            onPressed: () => Navigator.of(sheetCtx).pop(true),
          ),
        ],
      ),
    ),
  );
  return ok ?? false;
}

/// Cash-on-delivery checkout for every store group in the cart.
/// Collects the delivery address, customer name / phone and optional note,
/// creates one order per store on the Worker (single store: `POST /v1/orders`,
/// multiple stores: `POST /v1/orders/multi`) and returns the created orders
/// (or null when dismissed). A valid coupon is applied per eligible store
/// order by the server.
Future<List<MfOrder>?> showMfOrderCheckoutSheet(BuildContext context, {String? storeId}) {
  return showMfSheet<List<MfOrder>>(
    context: context,
    builder: (_) => _OrderCheckoutSheet(storeId: storeId),
  );
}

class _OrderCheckoutSheet extends StatefulWidget {
  const _OrderCheckoutSheet({this.storeId});

  /// Optional single-store restriction (null = every store in the cart).
  final String? storeId;

  @override
  State<_OrderCheckoutSheet> createState() => _OrderCheckoutSheetState();
}

class _OrderCheckoutSheetState extends State<_OrderCheckoutSheet> {
  final TextEditingController _name = TextEditingController();
  final TextEditingController _phone = TextEditingController();
  final TextEditingController _note = TextEditingController();
  final TextEditingController _coupon = TextEditingController();
  MfPlace? _drop;
  String? _error;
  bool _prefilled = false;
  bool _busy = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_prefilled) return;
    _prefilled = true;
    final state = AppScope.read(context);
    final session = state.session;
    if (session != null) {
      if (!session.guest) _name.text = session.name.trim();
      final contact = session.contact.trim();
      if (mfNormalizeBdPhone(contact) != null) _phone.text = contact;
    }
    _drop = state.startPlace;
  }

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    _note.dispose();
    _coupon.dispose();
    super.dispose();
  }

  List<MfCartStoreGroup> _groups(AppState state) {
    final all = state.cartGroups;
    final only = widget.storeId;
    if (only == null) return all;
    return all.where((g) => g.storeId == only).toList(growable: false);
  }

  List<Map<String, Object>> _itemsFor(MfCartStoreGroup group) => [
        for (final line in group.lines)
          <String, Object>{'productId': line.product.id, 'variant': line.variantIndex, 'qty': line.qty},
      ];

  Future<void> _changeAddress(Color accent) async {
    final state = AppScope.read(context);
    final current = _drop;
    final res = await pickMfPlaceResult(
      context,
      selected: current,
      title: state.t('orderDeliverTo'),
      accent: accent,
      nearLat: current?.lat,
      nearLng: current?.lng,
      allowMap: true,
    );
    if (res == null || !mounted) return;
    MfPlace? picked;
    if (!res.wantsMap) {
      picked = res.place;
    } else {
      final pinned = await pushScreen<MfMapPick>(
        context,
        MapPickScreen(
          initialLat: current?.lat,
          initialLng: current?.lng,
          accent: accent,
          title: '${state.t('mapPickPinTitle')} · ${state.t('orderDeliverTo')}',
        ),
      );
      picked = pinned?.place;
    }
    if (picked == null || !mounted) return;
    setState(() {
      _drop = picked;
      _error = null;
    });
  }

  Future<void> _submit(Color accent) async {
    if (_busy) return;
    final state = AppScope.read(context);
    final closed = _groups(state).any((g) => !(state.catalog.store(g.storeId)?.isOpen ?? true));
    if (closed) {
      setState(() => _error = state.t('orderStorePaused'));
      return;
    }
    final name = _name.text.trim();
    final phoneRaw = _phone.text.trim();
    final note = _note.text.trim();
    final coupon = _coupon.text.trim();
    if (name.length < 2) {
      setState(() => _error = state.t('bookingNameRequired'));
      return;
    }
    final phone = mfNormalizeBdPhone(phoneRaw);
    if (phone == null) {
      setState(() => _error = state.t('invalidPhone'));
      return;
    }
    final drop = _drop;
    if (drop == null) {
      setState(() => _error = state.t('orderAddressRequired'));
      return;
    }
    final groups = _groups(state);
    if (groups.isEmpty) {
      setState(() => _error = state.t('cartEmptyTitle'));
      return;
    }
    setState(() {
      _error = null;
      _busy = true;
    });
    try {
      final point = MfBookingPoint(name: drop.name, label: drop.label, lat: drop.lat, lng: drop.lng);
      final List<MfOrder> orders;
      if (groups.length == 1) {
        orders = <MfOrder>[
          await state.api.createOrder(
            storeId: groups.first.storeId,
            items: _itemsFor(groups.first),
            drop: point,
            customerName: name,
            customerPhone: phone,
            note: note,
            couponCode: coupon,
            notifyKey: state.notifyKey,
          ),
        ];
      } else {
        orders = await state.api.createOrders(
          stores: [
            for (final g in groups)
              <String, Object>{'storeId': g.storeId, 'items': _itemsFor(g)},
          ],
          drop: point,
          customerName: name,
          customerPhone: phone,
          note: note,
          couponCode: coupon,
          notifyKey: state.notifyKey,
        );
      }
      if (!mounted) return;
      await state.saveOrders(orders);
      await state.clearCart();
      if (!mounted) return;
      Navigator.of(context).pop(orders);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = mfOrderErrorText(state, e);
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = state.t('orderFailed');
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final isBn = state.isBn;
    final groups = _groups(state);
    final multi = groups.length > 1;
    final service = groups.isEmpty ? 'food' : groups.first.service;
    final accent = mfOrderAccent(service);
    final subtotal = groups.fold<int>(0, (s, g) => s + g.subtotal);
    final delivery = groups.fold<int>(0, (s, g) => s + g.deliveryFee);
    final total = subtotal + delivery;
    final drop = _drop;
    final addressText = drop == null ? '' : drop.title(state.catalog, isBn: isBn);
    final addressSub = drop == null ? '' : drop.subtitle(state.catalog, isBn: isBn);
    final singleStore = groups.isEmpty ? null : state.catalog.store(groups.first.storeId);
    final multiLabel = state.t('orderMultiStoresSubtitle').replaceAll('{n}', digitsFor(isBn, groups.length));

    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              MfSheetHeader(
                title: state.t('orderCheckoutTitle'),
                subtitle: multi ? multiLabel : (singleStore?.label(isBn) ?? ''),
                onClose: () => Navigator.of(context).pop(),
              ),
              const SizedBox(height: 4),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: accent.withValues(alpha: context.isDark ? 0.16 : 0.07),
                  borderRadius: BorderRadius.circular(MfRadii.l),
                  border: Border.all(color: accent.withValues(alpha: 0.35)),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Padding(
                          padding: const EdgeInsets.only(top: 2),
                          child: Icon(Icons.storefront_rounded, size: 18, color: accent),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            multi
                                ? multiLabel
                                : '${state.t('orderStoreLabel')}: ${singleStore?.label(isBn) ?? ''}',
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: context.mfText.titleSmall?.copyWith(fontSize: 13.5, fontWeight: FontWeight.w700),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Padding(
                          padding: const EdgeInsets.only(top: 2),
                          child: const Icon(Icons.location_on_rounded, size: 18, color: MfColors.danger),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                state.t('orderDeliverTo'),
                                style: context.mfText.labelSmall?.copyWith(fontSize: 10.5, color: context.mfMuted, fontWeight: FontWeight.w600),
                              ),
                              if (drop == null)
                                Text(
                                  state.t('orderAddressRequired'),
                                  style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, color: MfColors.danger, fontWeight: FontWeight.w600),
                                )
                              else ...[
                                Text(
                                  addressText,
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                  style: context.mfText.titleSmall?.copyWith(fontSize: 13, fontWeight: FontWeight.w700),
                                ),
                                if (addressSub.isNotEmpty)
                                  Text(
                                    addressSub,
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                    style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfInkSoft),
                                  ),
                              ],
                            ],
                          ),
                        ),
                        const SizedBox(width: 6),
                        TextButton(
                          onPressed: _busy ? null : () => _changeAddress(accent),
                          child: Text(state.t('orderChooseAddress')),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.fromLTRB(14, 10, 14, 10),
                decoration: BoxDecoration(
                  color: context.mfSurface,
                  borderRadius: BorderRadius.circular(MfRadii.l),
                  border: Border.all(color: context.mfLine, width: 1.1),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    for (var gi = 0; gi < groups.length; gi++) ...[
                      if (multi) ...[
                        if (gi > 0) const Padding(padding: EdgeInsets.symmetric(vertical: 6), child: MfDashedDivider()),
                        Row(
                          children: [
                            Text(state.catalog.store(groups[gi].storeId)?.emoji ?? '🏪', style: const TextStyle(fontSize: 16, height: 1.1)),
                            const SizedBox(width: 6),
                            Expanded(
                              child: Text(
                                state.catalog.storeName(groups[gi].storeId, isBn),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: context.mfText.labelLarge?.copyWith(fontSize: 12.5, fontWeight: FontWeight.w800),
                              ),
                            ),
                            const SizedBox(width: 6),
                            Column(
                              crossAxisAlignment: CrossAxisAlignment.end,
                              children: [
                                Text(
                                  state.t('cartDelivery'),
                                  style: context.mfText.labelSmall?.copyWith(fontSize: 9.5, color: context.mfMuted),
                                ),
                                Text(
                                  groups[gi].deliveryFee == 0 ? state.t('freeDelivery') : moneyFor(isBn, groups[gi].deliveryFee),
                                  style: context.mfText.labelLarge?.copyWith(fontSize: 12, fontWeight: FontWeight.w700),
                                ),
                              ],
                            ),
                          ],
                        ),
                        const SizedBox(height: 2),
                      ],
                      for (final line in groups[gi].lines)
                        Padding(
                          padding: const EdgeInsets.symmetric(vertical: 3),
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Expanded(
                                child: Text(
                                  '${digitsFor(isBn, line.qty)} × ${line.product.label(isBn)}'
                                  '${line.variantLabel(isBn).isEmpty ? '' : ' (${line.variantLabel(isBn)})'}',
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                  style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, color: context.mfInkSoft),
                                ),
                              ),
                              const SizedBox(width: 8),
                              Text(
                                moneyFor(isBn, line.lineTotal),
                                style: context.mfText.labelLarge?.copyWith(fontSize: 12.5, fontWeight: FontWeight.w700),
                              ),
                            ],
                          ),
                        ),
                    ],
                    const Padding(padding: EdgeInsets.symmetric(vertical: 6), child: MfDashedDivider()),
                    _billRow(context, state.t('cartSubtotal'), moneyFor(isBn, subtotal)),
                    _billRow(context, state.t('cartDelivery'), delivery == 0 ? state.t('freeDelivery') : moneyFor(isBn, delivery)),
                    const SizedBox(height: 2),
                    _billRow(context, state.t('cartTotal'), moneyFor(isBn, total), strong: true, accent: accent),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              MfTextField(
                controller: _name,
                label: state.t('bookingNameLabel'),
                hint: state.t('bookingNameHint'),
                prefixIcon: Icons.person_rounded,
                textCapitalization: TextCapitalization.words,
                maxLength: 60,
                textInputAction: TextInputAction.next,
                onChanged: (_) {
                  if (_error != null) setState(() => _error = null);
                },
              ),
              const SizedBox(height: 10),
              MfTextField(
                controller: _phone,
                label: state.t('bookingPhoneLabel'),
                hint: state.t('bookingPhoneHint'),
                prefixIcon: Icons.phone_iphone_rounded,
                keyboardType: TextInputType.phone,
                maxLength: 16,
                inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9+\s\-]'))],
                textInputAction: TextInputAction.next,
                onChanged: (_) {
                  if (_error != null) setState(() => _error = null);
                },
              ),
              const SizedBox(height: 10),
              MfTextField(
                controller: _note,
                label: state.t('orderNoteLabel'),
                hint: state.t('orderNoteHint'),
                prefixIcon: Icons.sticky_note_2_rounded,
                maxLines: 1,
                maxLength: 240,
                textInputAction: TextInputAction.next,
                onChanged: (_) {
                  if (_error != null) setState(() => _error = null);
                },
              ),
              const SizedBox(height: 10),
              MfTextField(
                controller: _coupon,
                label: state.t('couponCode'),
                hint: state.t('couponHint'),
                prefixIcon: Icons.local_offer_outlined,
                maxLines: 1,
                maxLength: 24,
                textCapitalization: TextCapitalization.characters,
                textInputAction: TextInputAction.done,
                onChanged: (_) {
                  if (_error != null) setState(() => _error = null);
                },
              ),
              if (state.offers.isNotEmpty) ...[
                const SizedBox(height: 8),
                Row(
                  children: [
                    Icon(Icons.local_offer_rounded, size: 15, color: accent),
                    const SizedBox(width: 5),
                    Expanded(
                      child: Text(
                        state.t('couponAvailable'),
                        style: context.mfText.labelMedium?.copyWith(fontSize: 12, fontWeight: FontWeight.w700, color: accent),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  children: [
                    for (final offer in state.offers)
                      InkWell(
                        borderRadius: BorderRadius.circular(MfRadii.pill),
                        onTap: _busy
                            ? null
                            : () {
                                setState(() {
                                  _coupon.text = offer.code;
                                  _error = null;
                                });
                              },
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                          decoration: BoxDecoration(
                            color: accent.withValues(alpha: context.isDark ? 0.18 : 0.08),
                            borderRadius: BorderRadius.circular(MfRadii.pill),
                            border: Border.all(color: accent.withValues(alpha: 0.35)),
                          ),
                          child: Text(
                            '${offer.emoji} ${offer.code}',
                            style: context.mfText.labelMedium?.copyWith(fontSize: 12, fontWeight: FontWeight.w700, color: accent),
                          ),
                        ),
                      ),
                  ],
                ),
              ],
              if (multi) ...[
                const SizedBox(height: 4),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Padding(
                      padding: const EdgeInsets.only(top: 2),
                      child: Icon(Icons.info_outline_rounded, size: 15, color: context.mfMuted),
                    ),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Text(
                        state.t('orderCouponMultiNote'),
                        style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfMuted),
                      ),
                    ),
                  ],
                ),
              ],
              if (_error != null) ...[
                const SizedBox(height: 8),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                  decoration: BoxDecoration(
                    color: MfColors.danger.withValues(alpha: context.isDark ? 0.18 : 0.09),
                    borderRadius: BorderRadius.circular(MfRadii.m),
                  ),
                  child: Row(
                    children: [
                      const Icon(Icons.error_outline_rounded, size: 18, color: MfColors.danger),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          _error!,
                          style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, color: MfColors.danger, fontWeight: FontWeight.w600),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
              const SizedBox(height: 9),
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Padding(
                    padding: const EdgeInsets.only(top: 1),
                    child: Icon(Icons.payments_rounded, size: 16, color: context.mfMuted),
                  ),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      state.t('orderCashNote'),
                      style: context.mfText.bodySmall?.copyWith(fontSize: 12, color: context.mfMuted),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              MfButton(
                label: state.t('orderPlace'),
                icon: Icons.check_circle_rounded,
                color: accent,
                loading: _busy,
                onPressed: _busy ? null : () => _submit(accent),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _billRow(BuildContext context, String label, String value, {bool strong = false, Color? accent}) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(
        children: [
          Expanded(
            child: Text(
              label,
              style: context.mfText.bodyMedium?.copyWith(
                fontWeight: strong ? FontWeight.w700 : FontWeight.w400,
                color: strong ? context.mfInk : context.mfInkSoft,
              ),
            ),
          ),
          Text(
            value,
            style: context.mfText.titleSmall?.copyWith(
              fontSize: strong ? 16 : 13.5,
              fontWeight: strong ? FontWeight.w800 : FontWeight.w600,
              color: strong ? accent : null,
            ),
          ),
        ],
      ),
    );
  }
}
