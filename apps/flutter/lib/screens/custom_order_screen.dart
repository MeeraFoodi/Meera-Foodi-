import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/app_state.dart';
import '../core/booking.dart';
import '../core/nav.dart';
import '../core/order.dart';
import '../core/place.dart';
import '../core/ui.dart';
import '../widgets/area_picker.dart';
import '../widgets/booking_parts.dart';
import '../widgets/order_parts.dart';
import '../widgets/page_header.dart';
import '../widgets/route_parts.dart';
import 'custom_order_track_screen.dart';
import 'map_pick_screen.dart';

/// Custom Order module: the customer lists anything they need that is not in
/// the app (name, details, pieces, expected per-piece price and an optional
/// photo), picks a delivery address and sees an estimated bill: items +
/// fixed service charge (৳20) + fixed delivery charge (৳60). The request goes
/// to nearby riders, never a store; the rider buys the items, can add an extra
/// charge if the real price is higher, and collects the total in cash.
class CustomOrderScreen extends StatefulWidget {
  const CustomOrderScreen({super.key});

  @override
  State<CustomOrderScreen> createState() => _CustomOrderScreenState();
}

const int _kServiceCharge = 20;
const int _kDeliveryCharge = 60;
const int _kMaxItems = 12;
const int _kMaxQty = 99;
const int _kMaxUnitPrice = 100000;
const int _kMaxItemsTotal = 250000;
const int _kMaxImageBytes = 450 * 1024;

class _ItemDraft {
  final TextEditingController name = TextEditingController();
  final TextEditingController details = TextEditingController();
  final TextEditingController qty = TextEditingController(text: '1');
  final TextEditingController price = TextEditingController();
  String imageId = '';
  String imageUrl = '';
  bool uploading = false;

  void dispose() {
    name.dispose();
    details.dispose();
    qty.dispose();
    price.dispose();
  }
}

class _CustomOrderScreenState extends State<CustomOrderScreen> {
  final ImagePicker _picker = ImagePicker();
  final List<_ItemDraft> _items = <_ItemDraft>[];
  final TextEditingController _name = TextEditingController();
  final TextEditingController _phone = TextEditingController();
  final TextEditingController _note = TextEditingController();
  MfPlace? _drop;
  bool _initialised = false;
  bool _busy = false;
  String? _error;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_initialised) return;
    _initialised = true;
    final state = AppScope.read(context);
    _drop = state.startPlace;
    final session = state.session;
    if (session != null && !session.guest) {
      final name = session.name.trim();
      if (name.isNotEmpty) _name.text = name;
      final contact = session.contact.trim();
      if (mfNormalizeBdPhone(contact) != null) _phone.text = contact;
    }
    _items.add(_ItemDraft());
  }

  @override
  void dispose() {
    for (final d in _items) {
      d.dispose();
    }
    _name.dispose();
    _phone.dispose();
    _note.dispose();
    super.dispose();
  }

  int _qtyOf(_ItemDraft d) => int.tryParse(d.qty.text.trim()) ?? 0;
  int _priceOf(_ItemDraft d) => int.tryParse(d.price.text.trim()) ?? 0;

  int get _itemsSubtotal {
    var total = 0;
    for (final d in _items) {
      final q = _qtyOf(d);
      final p = _priceOf(d);
      if (q > 0 && p > 0) total += q * p;
    }
    return total;
  }

  int get _estimatedTotal => _itemsSubtotal + _kServiceCharge + _kDeliveryCharge;

  void _addItem() {
    final state = AppScope.read(context);
    if (_items.length >= _kMaxItems) {
      showMfToast(context, state.t('customItemsMax'), tone: MfToastTone.warning);
      return;
    }
    setState(() {
      _items.add(_ItemDraft());
      _error = null;
    });
  }

  void _removeItem(int index) {
    if (_items.length <= 1) return;
    final removed = _items.removeAt(index);
    removed.dispose();
    setState(() => _error = null);
  }

  Future<void> _pickDrop() async {
    final state = AppScope.read(context);
    final start = state.startPlace;
    final current = _drop;
    final res = await pickMfPlaceResult(
      context,
      selected: current,
      title: state.t('orderDeliverTo'),
      accent: MfColors.custom,
      nearLat: current?.lat ?? start?.lat,
      nearLng: current?.lng ?? start?.lng,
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
          initialLat: current?.lat ?? start?.lat,
          initialLng: current?.lng ?? start?.lng,
          accent: MfColors.custom,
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

  Future<void> _pickItemImage(_ItemDraft draft) async {
    if (draft.uploading) return;
    final state = AppScope.read(context);
    final source = await showMfSheet<ImageSource>(
      context: context,
      builder: (sheetCtx) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 14),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            MfSheetHeader(
              title: state.t('uploadPhotoTitle'),
              subtitle: state.t('customPhotoSheetHint'),
              onClose: () => Navigator.of(sheetCtx).pop(),
            ),
            const SizedBox(height: 8),
            _ImageSourceTile(
              icon: Icons.photo_camera_rounded,
              label: state.t('uploadFromCamera'),
              onTap: () => Navigator.of(sheetCtx).pop(ImageSource.camera),
            ),
            const SizedBox(height: 8),
            _ImageSourceTile(
              icon: Icons.photo_library_rounded,
              label: state.t('uploadFromFiles'),
              onTap: () => Navigator.of(sheetCtx).pop(ImageSource.gallery),
            ),
          ],
        ),
      ),
    );
    if (source == null || !mounted) return;
    XFile? file;
    try {
      file = await _picker.pickImage(
        source: source,
        maxWidth: 1600,
        maxHeight: 1600,
        imageQuality: 78,
      );
    } catch (_) {
      if (mounted) showMfToast(context, state.t('customItemImageFailed'), tone: MfToastTone.error);
      return;
    }
    if (file == null || !mounted) return;
    Uint8List bytes;
    try {
      bytes = await file.readAsBytes();
    } catch (_) {
      if (mounted) showMfToast(context, state.t('customItemImageFailed'), tone: MfToastTone.error);
      return;
    }
    if (!mounted) return;
    if (bytes.isEmpty) {
      showMfToast(context, state.t('customItemImageFailed'), tone: MfToastTone.error);
      return;
    }
    if (bytes.length > _kMaxImageBytes) {
      showMfToast(context, state.t('customItemImageTooLarge'), tone: MfToastTone.warning);
      return;
    }
    final lower = file.name.toLowerCase();
    final declared = (file.mimeType ?? '').toLowerCase();
    final String mime;
    if (declared == 'image/png' || declared == 'image/webp' || declared == 'image/jpeg') {
      mime = declared;
    } else if (lower.endsWith('.png')) {
      mime = 'image/png';
    } else if (lower.endsWith('.webp')) {
      mime = 'image/webp';
    } else {
      mime = 'image/jpeg';
    }
    setState(() {
      draft.uploading = true;
      _error = null;
    });
    try {
      final uploaded = await state.api.uploadItemMedia('data:$mime;base64,${base64Encode(bytes)}');
      if (!mounted) return;
      setState(() {
        draft.uploading = false;
        draft.imageId = uploaded.id;
        draft.imageUrl = uploaded.url;
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => draft.uploading = false);
      showMfToast(
        context,
        state.t(e.code == 'image_too_large' ? 'customItemImageTooLarge' : 'customItemImageFailed'),
        tone: MfToastTone.error,
      );
    } catch (_) {
      if (!mounted) return;
      setState(() => draft.uploading = false);
      showMfToast(context, state.t('customItemImageFailed'), tone: MfToastTone.error);
    }
  }

  void _removeItemImage(_ItemDraft draft) {
    setState(() {
      draft.imageId = '';
      draft.imageUrl = '';
    });
  }

  void _showError(AppState state, String message) {
    setState(() => _error = message);
    showMfToast(context, message, tone: MfToastTone.error);
  }

  Future<void> _submit() async {
    if (_busy) return;
    final state = AppScope.read(context);
    if (_items.any((d) => d.uploading)) {
      _showError(state, state.t('customItemUploading'));
      return;
    }
    if (_items.isEmpty) {
      _showError(state, state.t('customNoItems'));
      return;
    }
    final serverItems = <Map<String, dynamic>>[];
    var subtotal = 0;
    for (final d in _items) {
      final name = d.name.text.trim();
      if (name.length < 2) {
        _showError(state, state.t('customItemNameRequired'));
        return;
      }
      final qty = int.tryParse(d.qty.text.trim());
      if (qty == null || qty < 1 || qty > _kMaxQty) {
        _showError(state, state.t('customItemQtyInvalid'));
        return;
      }
      final price = int.tryParse(d.price.text.trim());
      if (price == null || price < 1 || price > _kMaxUnitPrice) {
        _showError(state, state.t('customItemPriceInvalid'));
        return;
      }
      subtotal += qty * price;
      serverItems.add({
        'name': name,
        'details': d.details.text.trim(),
        'qty': qty,
        'unitPrice': price,
        if (d.imageId.isNotEmpty) 'imageId': d.imageId,
      });
    }
    if (subtotal < 1 || subtotal > _kMaxItemsTotal) {
      _showError(state, state.t('customOrderTooLarge'));
      return;
    }
    final name = _name.text.trim();
    if (name.length < 2) {
      _showError(state, state.t('bookingNameRequired'));
      return;
    }
    final phone = mfNormalizeBdPhone(_phone.text.trim());
    if (phone == null) {
      _showError(state, state.t('invalidPhone'));
      return;
    }
    final drop = _drop;
    if (drop == null) {
      _showError(state, state.t('orderAddressRequired'));
      return;
    }
    setState(() {
      _error = null;
      _busy = true;
    });
    try {
      final point = MfBookingPoint(name: drop.name, label: drop.label, lat: drop.lat, lng: drop.lng);
      final order = await state.api.createCustomOrder(
        items: serverItems,
        drop: point,
        customerName: name,
        customerPhone: phone,
        note: _note.text.trim(),
        notifyKey: state.notifyKey,
      );
      if (!mounted) return;
      await state.saveOrder(order);
      if (!mounted) return;
      setState(() => _busy = false);
      await pushScreen<void>(context, CustomOrderTrackScreen(orderId: order.id));
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _busy = false);
      _showError(state, mfOrderErrorText(state, e));
    } catch (_) {
      if (!mounted) return;
      setState(() => _busy = false);
      _showError(state, state.t('customOrderFailed'));
    }
  }

  Future<void> _openTrack(String id) async {
    await pushScreen<void>(context, CustomOrderTrackScreen(orderId: id));
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final isBn = state.isBn;
    final drop = _drop;
    final active = state.orderHistory.where((o) => o.isCustom && o.isActive).toList(growable: false);
    final subtotal = _itemsSubtotal;
    final total = _estimatedTotal;

    return Scaffold(
      body: Column(
        children: [
          Expanded(
            child: SingleChildScrollView(
              padding: EdgeInsets.zero,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  MfBandHeader(
                    title: state.t('customTitle'),
                    subtitle: state.t('customSub'),
                    accent: MfColors.custom,
                  ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 14, 16, 20),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        if (active.isNotEmpty) ...[
                          MfSectionHeader(title: state.t('customActiveTitle')),
                          const SizedBox(height: 8),
                          for (final o in active) ...[
                            _ActiveCustomCard(
                              order: o,
                              onTap: () => _openTrack(o.id),
                            ),
                            const SizedBox(height: 8),
                          ],
                          const SizedBox(height: 6),
                        ],
                        Container(
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: MfColors.custom.withValues(alpha: context.isDark ? 0.18 : 0.07),
                            borderRadius: BorderRadius.circular(MfRadii.l),
                            border: Border.all(color: MfColors.custom.withValues(alpha: 0.3)),
                          ),
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Icon(Icons.edit_note_rounded, size: 22, color: MfColors.custom),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(
                                  state.t('customIntro'),
                                  style: context.mfText.bodySmall?.copyWith(
                                    fontSize: 12.5,
                                    height: 1.4,
                                    color: context.mfInkSoft,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                        if (_error != null) ...[
                          const SizedBox(height: 10),
                          MfNoticeBanner(
                            message: _error!,
                            icon: Icons.error_outline_rounded,
                            color: MfColors.danger,
                          ),
                        ],
                        const SizedBox(height: 16),
                        MfSectionHeader(title: state.t('customItemsTitle')),
                        const SizedBox(height: 10),
                        for (var i = 0; i < _items.length; i++) ...[
                          _ItemCard(
                            index: i,
                            draft: _items[i],
                            canRemove: _items.length > 1,
                            isBn: isBn,
                            priceText: moneyFor(isBn, (_qtyOfSafe(_items[i]) * _priceOfSafe(_items[i]))),
                            onRemove: () => _removeItem(i),
                            onPickImage: () => _pickItemImage(_items[i]),
                            onRemoveImage: () => _removeItemImage(_items[i]),
                            onChanged: () => setState(() => _error = null),
                          ),
                          const SizedBox(height: 10),
                        ],
                        if (_items.length < _kMaxItems) ...[
                          MfButton(
                            label: state.t('customAddItem'),
                            icon: Icons.add_rounded,
                            variant: MfButtonVariant.outline,
                            color: MfColors.custom,
                            onPressed: _addItem,
                          ),
                          const SizedBox(height: 18),
                        ],
                        MfSectionHeader(title: state.t('customContactTitle')),
                        const SizedBox(height: 10),
                        MfTextField(
                          key: const ValueKey('custom-name'),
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
                        const SizedBox(height: 12),
                        MfTextField(
                          key: const ValueKey('custom-phone'),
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
                        const SizedBox(height: 18),
                        MfSectionHeader(title: state.t('customAddressTitle')),
                        const SizedBox(height: 10),
                        _AddressCard(
                          title: drop == null
                              ? state.t('customAddressHint')
                              : drop.title(state.catalog, isBn: isBn),
                          subtitle: drop == null ? '' : drop.subtitle(state.catalog, isBn: isBn),
                          onTap: _pickDrop,
                          changeLabel: state.t('customChangeAddress'),
                        ),
                        const SizedBox(height: 14),
                        MfTextField(
                          key: const ValueKey('custom-note'),
                          controller: _note,
                          label: state.t('customNoteLabel'),
                          hint: state.t('bookingNoteHint'),
                          prefixIcon: Icons.sticky_note_2_rounded,
                          maxLines: 2,
                          maxLength: 240,
                          textInputAction: TextInputAction.done,
                        ),
                        const SizedBox(height: 18),
                        MfSectionHeader(title: state.t('customEstimateTitle')),
                        const SizedBox(height: 10),
                        _EstimateCard(
                          itemsLabel: state.t('customEstimatedItems'),
                          itemsValue: moneyFor(isBn, subtotal),
                          serviceLabel: state.t('customServiceCharge'),
                          serviceValue: moneyFor(isBn, _kServiceCharge),
                          deliveryLabel: state.t('customDeliveryCharge'),
                          deliveryValue: moneyFor(isBn, _kDeliveryCharge),
                          totalLabel: state.t('customEstimatedTotal'),
                          totalValue: moneyFor(isBn, total),
                          note: state.t('customEstimateNote'),
                        ),
                        const SizedBox(height: 12),
                        Row(
                          children: [
                            Icon(Icons.payments_rounded, size: 16, color: context.mfMuted),
                            const SizedBox(width: 6),
                            Expanded(
                              child: Text(
                                state.t('bookingCashNote'),
                                style: context.mfText.bodySmall?.copyWith(fontSize: 12, color: context.mfMuted),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        Center(
                          child: TextButton.icon(
                            onPressed: () => _showCustomOrderHistory(context),
                            icon: const Icon(Icons.history_rounded, size: 18),
                            label: Text(state.t('ordersTitle')),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
          MfBookingBar(
            label: state.t('customEstimatedTotal'),
            value: moneyFor(isBn, total),
            actionLabel: state.t('customPlaceOrder'),
            icon: Icons.edit_note_rounded,
            accent: MfColors.custom,
            onAction: _busy ? null : _submit,
          ),
        ],
      ),
    );
  }

  int _qtyOfSafe(_ItemDraft d) {
    final q = _qtyOf(d);
    return q > 0 ? q : 0;
  }

  int _priceOfSafe(_ItemDraft d) {
    final p = _priceOf(d);
    return p > 0 ? p : 0;
  }

  Future<void> _showCustomOrderHistory(BuildContext context) async {
    final state = AppScope.read(context);
    final orders = state.orderHistory.where((o) => o.isCustom).toList(growable: false);
    await showMfSheet<void>(
      context: context,
      builder: (sheetCtx) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 14),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            MfSheetHeader(
              title: state.t('customTitle'),
              onClose: () => Navigator.of(sheetCtx).pop(),
            ),
            const SizedBox(height: 4),
            if (orders.isEmpty)
              MfEmptyState(
                icon: Icons.edit_note_rounded,
                iconColor: MfColors.custom,
                title: state.t('ordersEmptyTitle'),
                message: state.t('ordersEmptyMsg'),
                compact: true,
              )
            else
              ConstrainedBox(
                constraints: const BoxConstraints(maxHeight: 430),
                child: ListView.separated(
                  shrinkWrap: true,
                  itemCount: orders.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 8),
                  itemBuilder: (_, i) {
                    final o = orders[i];
                    return _HistoryTile(
                      order: o,
                      onTap: () {
                        Navigator.of(sheetCtx).pop();
                        _openTrack(o.id);
                      },
                    );
                  },
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _ImageSourceTile extends StatelessWidget {
  const _ImageSourceTile({required this.icon, required this.label, required this.onTap});

  final IconData icon;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: context.mfSurface2,
      borderRadius: BorderRadius.circular(MfRadii.l),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
          child: Row(
            children: [
              Icon(icon, color: MfColors.custom, size: 22),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  label,
                  style: context.mfText.titleSmall?.copyWith(fontSize: 14, fontWeight: FontWeight.w600),
                ),
              ),
              const Icon(Icons.chevron_right_rounded, size: 20),
            ],
          ),
        ),
      ),
    );
  }
}

class _ItemCard extends StatelessWidget {
  const _ItemCard({
    required this.index,
    required this.draft,
    required this.canRemove,
    required this.isBn,
    required this.priceText,
    required this.onRemove,
    required this.onPickImage,
    required this.onRemoveImage,
    required this.onChanged,
  });

  final int index;
  final _ItemDraft draft;
  final bool canRemove;
  final bool isBn;
  final String priceText;
  final VoidCallback onRemove;
  final VoidCallback onPickImage;
  final VoidCallback onRemoveImage;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 10, 12, 12),
      decoration: BoxDecoration(
        color: context.mfSurface,
        borderRadius: BorderRadius.circular(MfRadii.l),
        border: Border.all(color: context.mfLine, width: 1.1),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Container(
                width: 28,
                height: 28,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: MfColors.custom.withValues(alpha: context.isDark ? 0.28 : 0.12),
                  shape: BoxShape.circle,
                ),
                child: Text(
                  digitsFor(isBn, index + 1),
                  style: context.mfText.labelLarge?.copyWith(
                    fontSize: 13,
                    fontWeight: FontWeight.w800,
                    color: MfColors.custom,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  state.t('customItemLabel').replaceAll('{n}', digitsFor(isBn, index + 1)),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: context.mfText.titleSmall?.copyWith(fontSize: 14, fontWeight: FontWeight.w700),
                ),
              ),
              if (priceText != moneyFor(isBn, 0))
                Padding(
                  padding: const EdgeInsets.only(right: 6),
                  child: Text(
                    priceText,
                    style: context.mfText.titleSmall?.copyWith(
                      fontSize: 13.5,
                      fontWeight: FontWeight.w800,
                      color: MfColors.custom,
                    ),
                  ),
                ),
              if (canRemove)
                Semantics(
                  button: true,
                  label: state.t('customItemRemove'),
                  child: IconButton(
                    tooltip: state.t('customItemRemove'),
                    visualDensity: VisualDensity.compact,
                    iconSize: 20,
                    color: MfColors.danger,
                    onPressed: onRemove,
                    icon: const Icon(Icons.delete_outline_rounded),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 8),
          MfTextField(
            key: ValueKey('custom-item-$index-name'),
            controller: draft.name,
            label: state.t('customItemNameLabel'),
            hint: state.t('customItemNameHint'),
            prefixIcon: Icons.shopping_bag_outlined,
            maxLength: 80,
            textCapitalization: TextCapitalization.sentences,
            textInputAction: TextInputAction.next,
            onChanged: (_) => onChanged(),
          ),
          const SizedBox(height: 10),
          MfTextField(
            key: ValueKey('custom-item-$index-details'),
            controller: draft.details,
            label: state.t('customItemDetailsLabel'),
            hint: state.t('customItemDetailsHint'),
            prefixIcon: Icons.notes_rounded,
            maxLength: 200,
            textCapitalization: TextCapitalization.sentences,
            textInputAction: TextInputAction.next,
          ),
          const SizedBox(height: 10),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: MfTextField(
                  key: ValueKey('custom-item-$index-qty'),
                  controller: draft.qty,
                  label: state.t('customQtyLabel'),
                  hint: '1',
                  keyboardType: TextInputType.number,
                  maxLength: 2,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                  textInputAction: TextInputAction.next,
                  onChanged: (_) => onChanged(),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                flex: 2,
                child: MfTextField(
                  key: ValueKey('custom-item-$index-price'),
                  controller: draft.price,
                  label: state.t('customPriceLabel'),
                  hint: '0',
                  keyboardType: TextInputType.number,
                  maxLength: 6,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                  textInputAction: TextInputAction.done,
                  onChanged: (_) => onChanged(),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          if (draft.imageUrl.isNotEmpty)
            Row(
              children: [
                ClipRRect(
                  borderRadius: BorderRadius.circular(MfRadii.m),
                  child: Image.network(
                    draft.imageUrl,
                    width: 56,
                    height: 56,
                    fit: BoxFit.cover,
                    errorBuilder: (_, __, ___) => Container(
                      width: 56,
                      height: 56,
                      alignment: Alignment.center,
                      color: MfColors.custom.withValues(alpha: 0.12),
                      child: const Icon(Icons.image_rounded, color: MfColors.custom, size: 24),
                    ),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: TextButton.icon(
                    onPressed: draft.uploading ? null : onPickImage,
                    icon: const Icon(Icons.photo_library_rounded, size: 18),
                    label: Text(state.t('customItemImageChange')),
                  ),
                ),
                TextButton.icon(
                  onPressed: draft.uploading ? null : onRemoveImage,
                  style: TextButton.styleFrom(foregroundColor: MfColors.danger),
                  icon: const Icon(Icons.close_rounded, size: 18),
                  label: Text(state.t('customItemImageRemove')),
                ),
              ],
            )
          else
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: TextButton.icon(
                onPressed: draft.uploading ? null : onPickImage,
                icon: draft.uploading
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(strokeWidth: 2, color: MfColors.custom),
                      )
                    : const Icon(Icons.add_a_photo_outlined, size: 18),
                label: Text(
                  state.t(draft.uploading ? 'customItemUploading' : 'customItemImageAdd'),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class _AddressCard extends StatelessWidget {
  const _AddressCard({
    required this.title,
    required this.subtitle,
    required this.onTap,
    required this.changeLabel,
  });

  final String title;
  final String subtitle;
  final VoidCallback onTap;
  final String changeLabel;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: context.mfSurface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(MfRadii.l),
        side: BorderSide(color: context.mfLine, width: 1.1),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 12, 10, 12),
          child: Row(
            children: [
              Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(
                  color: MfColors.custom.withValues(alpha: context.isDark ? 0.24 : 0.1),
                  shape: BoxShape.circle,
                ),
                child: const Icon(Icons.location_on_rounded, size: 20, color: MfColors.custom),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      title,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.titleSmall?.copyWith(fontSize: 14, fontWeight: FontWeight.w700),
                    ),
                    if (subtitle.isNotEmpty) ...[
                      const SizedBox(height: 2),
                      Text(
                        subtitle,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfInkSoft),
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                decoration: BoxDecoration(
                  color: MfColors.custom.withValues(alpha: context.isDark ? 0.24 : 0.1),
                  borderRadius: BorderRadius.circular(MfRadii.pill),
                ),
                child: Text(
                  changeLabel,
                  style: context.mfText.labelSmall?.copyWith(
                    fontSize: 11.5,
                    fontWeight: FontWeight.w700,
                    color: MfColors.custom,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _EstimateCard extends StatelessWidget {
  const _EstimateCard({
    required this.itemsLabel,
    required this.itemsValue,
    required this.serviceLabel,
    required this.serviceValue,
    required this.deliveryLabel,
    required this.deliveryValue,
    required this.totalLabel,
    required this.totalValue,
    required this.note,
  });

  final String itemsLabel;
  final String itemsValue;
  final String serviceLabel;
  final String serviceValue;
  final String deliveryLabel;
  final String deliveryValue;
  final String totalLabel;
  final String totalValue;
  final String note;

  @override
  Widget build(BuildContext context) {
    Widget row(String label, String value, {bool strong = false}) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 4),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Text(
                  label,
                  style: context.mfText.bodySmall?.copyWith(
                    fontSize: strong ? 14 : 12.5,
                    height: 1.35,
                    fontWeight: strong ? FontWeight.w700 : FontWeight.w400,
                    color: strong ? context.mfInk : context.mfInkSoft,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Text(
                value,
                style: context.mfText.titleSmall?.copyWith(
                  fontSize: strong ? 18 : 13.5,
                  fontWeight: strong ? FontWeight.w800 : FontWeight.w600,
                  color: strong ? MfColors.custom : context.mfInk,
                ),
              ),
            ],
          ),
        );
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: context.mfSurface,
        borderRadius: BorderRadius.circular(MfRadii.l),
        border: Border.all(color: context.mfLine, width: 1.1),
        boxShadow: MfShadows.card(Theme.of(context).brightness),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: MfColors.custom.withValues(alpha: context.isDark ? 0.24 : 0.1),
                  shape: BoxShape.circle,
                ),
                child: const Icon(Icons.receipt_long_rounded, color: MfColors.custom, size: 20),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  totalLabel,
                  style: context.mfText.titleMedium?.copyWith(fontSize: 14.5, color: context.mfInkSoft),
                ),
              ),
              Text(
                totalValue,
                style: context.mfText.displaySmall?.copyWith(fontSize: 23, fontWeight: FontWeight.w800, color: MfColors.custom),
              ),
            ],
          ),
          const SizedBox(height: 8),
          const MfDashedDivider(),
          const SizedBox(height: 4),
          row(itemsLabel, itemsValue),
          row(serviceLabel, serviceValue),
          row(deliveryLabel, deliveryValue),
          const Divider(height: 14),
          row(totalLabel, totalValue, strong: true),
          const SizedBox(height: 6),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
            decoration: BoxDecoration(
              color: MfColors.custom.withValues(alpha: context.isDark ? 0.18 : 0.07),
              borderRadius: BorderRadius.circular(MfRadii.m),
            ),
            child: Text(
              note,
              style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, height: 1.35, color: context.mfInkSoft),
            ),
          ),
        ],
      ),
    );
  }
}

class _ActiveCustomCard extends StatelessWidget {
  const _ActiveCustomCard({required this.order, required this.onTap});

  final MfOrder order;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    return Material(
      color: MfColors.custom.withValues(alpha: context.isDark ? 0.18 : 0.08),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(MfRadii.l),
        side: BorderSide(color: MfColors.custom.withValues(alpha: 0.45), width: 1.1),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 10, 10, 10),
          child: Row(
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: const BoxDecoration(color: MfColors.custom, shape: BoxShape.circle),
                child: const Icon(Icons.edit_note_rounded, color: Colors.white, size: 21),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      mfOrderStatusText(state, order),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.titleSmall?.copyWith(fontSize: 14, fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 1),
                    Text(
                      '${digitsFor(state.isBn, order.id)} · ${moneyFor(state.isBn, order.total)}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfMuted),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
                decoration: BoxDecoration(color: MfColors.custom, borderRadius: BorderRadius.circular(MfRadii.pill)),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      state.t('customTrackAction'),
                      style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(width: 2),
                    const Icon(Icons.chevron_right_rounded, color: Colors.white, size: 16),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _HistoryTile extends StatelessWidget {
  const _HistoryTile({required this.order, required this.onTap});

  final MfOrder order;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final active = order.isActive;
    final color = order.isCompleted
        ? MfColors.success
        : (active ? MfColors.custom : (order.status == 'expired' ? MfColors.muted : MfColors.danger));
    final date = DateTime.fromMillisecondsSinceEpoch(order.createdAt);
    final dateText = '${digitsFor(state.isBn, date.day.toString().padLeft(2, '0'))}/'
        '${digitsFor(state.isBn, date.month.toString().padLeft(2, '0'))} '
        '${digitsFor(state.isBn, '${date.hour.toString().padLeft(2, '0')}:${date.minute.toString().padLeft(2, '0')}')}';
    return Material(
      color: context.mfSurface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(MfRadii.l),
        side: BorderSide(color: context.mfLine, width: 1.1),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 10, 10, 10),
          child: Row(
            children: [
              Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(
                  color: color.withValues(alpha: context.isDark ? 0.24 : 0.12),
                  shape: BoxShape.circle,
                ),
                child: Icon(
                  order.isCompleted ? Icons.check_rounded : Icons.edit_note_rounded,
                  size: 20,
                  color: color,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      digitsFor(state.isBn, order.id),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.titleSmall?.copyWith(fontSize: 13.5, fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 1),
                    Text(
                      '${mfOrderStatusText(state, order)} · $dateText',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: color, fontWeight: FontWeight.w600),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Text(
                moneyFor(state.isBn, order.total),
                style: context.mfText.titleSmall?.copyWith(fontSize: 13.5, fontWeight: FontWeight.w800),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
