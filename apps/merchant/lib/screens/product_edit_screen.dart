import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/media.dart';
import '../core/models.dart';
import '../core/state.dart';
import '../core/theme.dart';
import '../core/ui.dart';
import '../widgets/common.dart';
import '../widgets/header.dart';

/// Add or edit a shop product. Photos are compressed on the phone and uploaded
/// through `POST /v1/partner/media`; saving sends the product to admin
/// moderation, so it stays `pending` until an admin approves it for the
/// customer catalogue.
class ProductEditScreen extends StatefulWidget {
  const ProductEditScreen({super.key, this.product});

  final MfProduct? product;

  @override
  State<ProductEditScreen> createState() => _ProductEditScreenState();
}

class _ProductEditScreenState extends State<ProductEditScreen> {
  final _name = TextEditingController();
  final _nameBn = TextEditingController();
  final _price = TextEditingController();
  final _unit = TextEditingController();
  final _stock = TextEditingController();
  final _desc = TextEditingController();

  String _category = '';
  String _imageId = '';
  Uint8List? _preview;
  bool _uploading = false;
  bool _busy = false;
  String? _error;
  List<MfPartnerIssue> _issues = const [];

  bool get _editing => widget.product != null;

  @override
  void initState() {
    super.initState();
    final p = widget.product;
    if (p != null) {
      _name.text = p.name;
      _nameBn.text = p.nameBn;
      _category = p.category;
      _price.text = p.price > 0 ? p.price.toString() : '';
      _unit.text = p.unit;
      _stock.text = p.stock == null ? '' : p.stock.toString();
      _desc.text = p.description;
      _imageId = p.image;
    } else {
      final fees = AppScope.read(context).fees;
      if (fees.categories.isNotEmpty) _category = fees.categories.first.id;
    }
  }

  @override
  void dispose() {
    for (final c in [_name, _nameBn, _price, _unit, _stock, _desc]) {
      c.dispose();
    }
    super.dispose();
  }

  String _photoErrorText(MerchantState state, MerchantPhotoException e) {
    switch (e.code) {
      case 'invalid_image':
        return state.t('errImageInvalid');
      case 'image_too_large':
      case 'payload_too_large':
        return state.t('errImageTooLarge');
      case 'rate_limited':
        return state.t('rateLimited');
      case 'network':
      case 'timeout':
        return state.t('networkError');
      default:
        return state.t('unknownError');
    }
  }

  Future<void> _pickPhoto() async {
    if (_busy || _uploading) return;
    final state = AppScope.read(context);
    final source = await showMfSheet<ImageSource>(
      context: context,
      builder: (ctx) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 2, 16, 16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            MfSheetHeader(title: state.t('productPhoto'), onClose: () => Navigator.pop(ctx)),
            const SizedBox(height: 4),
            ListTile(
              leading: const Icon(Icons.photo_camera_rounded, color: MerchantColors.primary),
              title: Text(state.t('regPhotoCamera')),
              onTap: () => Navigator.pop(ctx, ImageSource.camera),
            ),
            ListTile(
              leading: const Icon(Icons.photo_library_rounded, color: MerchantColors.primary),
              title: Text(state.t('regPhotoGallery')),
              onTap: () => Navigator.pop(ctx, ImageSource.gallery),
            ),
            const SizedBox(height: 6),
          ],
        ),
      ),
    );
    if (source == null || !mounted) return;
    setState(() => _uploading = true);
    try {
      final out = await pickAndUploadPhoto(source: source, api: state.api);
      if (!mounted) return;
      setState(() {
        _imageId = out.id;
        _preview = out.bytes;
        _uploading = false;
        if (_error != null) _error = null;
      });
    } on MerchantPhotoException catch (e) {
      if (!mounted) return;
      setState(() => _uploading = false);
      if (e.code == 'cancelled') return;
      showMfToast(context, _photoErrorText(state, e), tone: MfToastTone.error);
    } catch (_) {
      if (!mounted) return;
      setState(() => _uploading = false);
      showMfToast(context, state.t('unknownError'), tone: MfToastTone.error);
    }
  }

  String? _validate(MerchantState state) {
    final t = state.t;
    if (_uploading) return t('errPhotoUploading');
    if (_name.text.trim().length < 2) return t('errProductName');
    if (_category.isEmpty) return t('errCategory');
    final price = int.tryParse(_price.text.trim());
    if (price == null || price < 1 || price > 1000000) return t('errProductPrice');
    final stockRaw = _stock.text.trim();
    if (stockRaw.isNotEmpty) {
      final stock = int.tryParse(stockRaw);
      if (stock == null || stock < 0 || stock > 1000000) return t('errProductStock');
    }
    if (_imageId.isEmpty) return t('errProductPhoto');
    return null;
  }

  void _clearError() {
    if (_error != null || _issues.isNotEmpty) {
      setState(() {
        _error = null;
        _issues = const [];
      });
    }
  }

  Future<void> _save() async {
    if (_busy) return;
    final state = AppScope.read(context);
    final ws = WorkspaceScope.of(context);
    FocusScope.of(context).unfocus();
    final err = _validate(state);
    if (err != null) {
      setState(() {
        _error = err;
        _issues = const [];
      });
      showMfToast(context, err, tone: MfToastTone.error);
      return;
    }
    final stockRaw = _stock.text.trim();
    final body = <String, dynamic>{
      'name': _name.text.trim(),
      'nameBn': _nameBn.text.trim(),
      'category': _category,
      'price': int.parse(_price.text.trim()),
      'unit': _unit.text.trim(),
      'stock': stockRaw.isEmpty ? null : int.parse(stockRaw),
      'description': _desc.text.trim(),
      'image': _imageId,
    };
    setState(() {
      _busy = true;
      _error = null;
      _issues = const [];
    });
    try {
      if (_editing) {
        await ws.updateProduct(widget.product!.id, body);
      } else {
        await ws.createProduct(body);
      }
      if (!mounted) return;
      showMfToast(
        context,
        state.t(_editing ? 'productUpdated' : 'productCreated'),
        tone: MfToastTone.success,
      );
      Navigator.of(context).pop(true);
    } on MerchantApiException catch (e) {
      if (!mounted) return;
      if (e.isAuthError) {
        Navigator.of(context).pop(false);
        return;
      }
      final rawIssues = e.data['issues'];
      final issues = <MfPartnerIssue>[
        if (rawIssues is List)
          for (final it in rawIssues)
            if (it is Map) MfPartnerIssue.fromJson(mfMap(it)),
      ];
      setState(() {
        _busy = false;
        _issues = issues;
        _error = e.code == 'invalid_product' && issues.isNotEmpty ? null : merchantErrorText(state, e);
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = state.t('unknownError');
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final isBn = state.isBn;
    final dark = context.isDark;
    final hasPhoto = _imageId.isNotEmpty || _preview != null;

    return Scaffold(
      body: Column(
        children: [
          MfBandHeader(
            title: state.t(_editing ? 'productsEdit' : 'productsAdd'),
            subtitle: state.fees.categories.isEmpty || _category.isEmpty
                ? null
                : categoryName(state, _category),
            accent: MerchantColors.primary,
            onBack: _busy ? null : () => Navigator.of(context).maybePop(),
          ),
          Expanded(
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 14, 16, 30),
              children: [
                MfSectionCard(
                  padding: const EdgeInsets.fromLTRB(14, 14, 14, 14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Text(
                        '${state.t('productPhoto')} *',
                        style: context.mfText.labelLarge?.copyWith(fontSize: 13.5, fontWeight: FontWeight.w700),
                      ),
                      const SizedBox(height: 8),
                      AspectRatio(
                        aspectRatio: 16 / 9,
                        child: Material(
                          color: context.mfSurface2,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(MfRadii.l),
                            side: BorderSide(
                              color: hasPhoto ? MerchantColors.primary.withValues(alpha: 0.5) : context.mfLineStrong,
                              width: 1.1,
                            ),
                          ),
                          clipBehavior: Clip.antiAlias,
                          child: InkWell(
                            onTap: _uploading ? null : _pickPhoto,
                            child: Stack(
                              fit: StackFit.expand,
                              children: [
                                if (_uploading)
                                  Center(
                                    child: Column(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        const SizedBox(width: 24, height: 24, child: CircularProgressIndicator(strokeWidth: 2.4)),
                                        const SizedBox(height: 8),
                                        Text(
                                          state.t('regPhotoUploading'),
                                          style: context.mfText.bodySmall?.copyWith(color: context.mfMuted),
                                        ),
                                      ],
                                    ),
                                  )
                                else if (_preview != null)
                                  Image.memory(_preview!, fit: BoxFit.cover, gaplessPlayback: true)
                                else if (_imageId.isNotEmpty)
                                  Image.network(
                                    mediaUrl(state, _imageId),
                                    fit: BoxFit.cover,
                                    errorBuilder: (_, __, ___) => Center(
                                      child: Icon(Icons.image_outlined, size: 36, color: context.mfMuted),
                                    ),
                                  )
                                else
                                  Center(
                                    child: Column(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Icon(
                                          Icons.add_photo_alternate_outlined,
                                          size: 34,
                                          color: dark ? MerchantColors.primary : MfColors.brand,
                                        ),
                                        const SizedBox(height: 6),
                                        Text(
                                          state.t('productPhotoPick'),
                                          style: context.mfText.bodyMedium?.copyWith(color: context.mfInkSoft, fontWeight: FontWeight.w600),
                                        ),
                                        const SizedBox(height: 2),
                                        Text(
                                          state.t('regPhotoHelp'),
                                          textAlign: TextAlign.center,
                                          maxLines: 2,
                                          overflow: TextOverflow.ellipsis,
                                          style: context.mfText.bodySmall?.copyWith(fontSize: 11, color: context.mfMuted),
                                        ),
                                      ],
                                    ),
                                  ),
                                if (hasPhoto && !_uploading)
                                  Positioned(
                                    right: 8,
                                    bottom: 8,
                                    child: Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                                      decoration: BoxDecoration(
                                        color: Colors.black.withValues(alpha: 0.62),
                                        borderRadius: BorderRadius.circular(MfRadii.pill),
                                      ),
                                      child: Row(
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          const Icon(Icons.photo_camera_back_outlined, size: 14, color: Colors.white),
                                          const SizedBox(width: 4),
                                          Text(
                                            state.t('productPhotoChange'),
                                            style: const TextStyle(
                                              fontFamily: MfTheme.fontBody,
                                              fontSize: 11.5,
                                              fontWeight: FontWeight.w600,
                                              color: Colors.white,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                MfSectionCard(
                  padding: const EdgeInsets.fromLTRB(14, 14, 14, 16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      MfTextField(
                        controller: _name,
                        label: '${state.t('productName')} *',
                        hint: state.t('productNameHint'),
                        prefixIcon: Icons.inventory_2_outlined,
                        maxLength: 80,
                        textCapitalization: TextCapitalization.words,
                        onChanged: (_) => _clearError(),
                      ),
                      const SizedBox(height: 10),
                      MfTextField(
                        controller: _nameBn,
                        label: state.t('productNameBn'),
                        hint: state.t('productNameBnHint'),
                        prefixIcon: Icons.translate_rounded,
                        maxLength: 80,
                        onChanged: (_) => _clearError(),
                      ),
                      const SizedBox(height: 14),
                      Text(
                        '${state.t('productCategory')} *',
                        style: context.mfText.labelLarge?.copyWith(fontSize: 13.5, fontWeight: FontWeight.w700),
                      ),
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          for (final c in state.fees.categories)
                            MfChip(
                              label: '${isBn ? c.nameBn : c.nameEn} · ${pctFor(isBn, c.pct)}',
                              selected: _category == c.id,
                              accent: MerchantColors.primary,
                              onTap: _busy
                                  ? null
                                  : () => setState(() {
                                        _category = c.id;
                                        _error = null;
                                      }),
                            ),
                        ],
                      ),
                      const SizedBox(height: 14),
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Expanded(
                            child: MfTextField(
                              controller: _price,
                              label: '${state.t('productPrice')} *',
                              hint: state.t('productPriceHint'),
                              prefixIcon: Icons.sell_outlined,
                              keyboardType: TextInputType.number,
                              maxLength: 7,
                              inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                              onChanged: (_) => _clearError(),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: MfTextField(
                              controller: _unit,
                              label: state.t('productUnit'),
                              hint: state.t('productUnitHint'),
                              prefixIcon: Icons.straighten_rounded,
                              maxLength: 20,
                              onChanged: (_) => _clearError(),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      MfTextField(
                        controller: _stock,
                        label: state.t('productStock'),
                        hint: state.t('productStockHint'),
                        prefixIcon: Icons.warehouse_outlined,
                        keyboardType: TextInputType.number,
                        maxLength: 7,
                        inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                        onChanged: (_) => _clearError(),
                      ),
                      const SizedBox(height: 10),
                      MfTextField(
                        controller: _desc,
                        label: state.t('productDesc'),
                        hint: state.t('productDescHint'),
                        prefixIcon: Icons.notes_rounded,
                        maxLines: 3,
                        maxLength: 500,
                        onChanged: (_) => _clearError(),
                      ),
                      const SizedBox(height: 4),
                      MfNotice(icon: Icons.verified_outlined, message: state.t('productPendingNote')),
                    ],
                  ),
                ),
                if (_issues.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: dark ? const Color(0xFF3A1A1D) : MfColors.redSoft,
                      borderRadius: BorderRadius.circular(MfRadii.l),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          state.t('statusIssuesTitle'),
                          style: context.mfText.titleSmall?.copyWith(
                            fontWeight: FontWeight.w700,
                            color: dark ? const Color(0xFFFFB4BA) : const Color(0xFF9B1C27),
                          ),
                        ),
                        const SizedBox(height: 4),
                        for (final it in _issues)
                          Padding(
                            padding: const EdgeInsets.only(top: 4),
                            child: Text(
                              '• ${issueText(state, it)}',
                              style: context.mfText.bodySmall?.copyWith(
                                height: 1.45,
                                color: dark ? const Color(0xFFFFB4BA) : const Color(0xFF9B1C27),
                              ),
                            ),
                          ),
                      ],
                    ),
                  ),
                ],
                if (_error != null) ...[
                  const SizedBox(height: 12),
                  MfErrorLine(message: _error!),
                ],
                const SizedBox(height: 16),
                MfButton(
                  label: state.t(_busy ? 'productSaving' : 'productSave'),
                  icon: Icons.save_outlined,
                  loading: _busy,
                  onPressed: _busy ? null : _save,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
