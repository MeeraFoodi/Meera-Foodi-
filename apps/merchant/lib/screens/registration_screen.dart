import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../core/api.dart';
import '../core/areas.dart';
import '../core/media.dart';
import '../core/models.dart';
import '../core/state.dart';
import '../core/theme.dart';
import '../core/ui.dart';
import '../widgets/common.dart';
import '../widgets/header.dart';

class _PhotoSlot {
  _PhotoSlot({this.id = ''});

  String id;
  Uint8List? preview;
  bool uploading = false;

  bool get hasPhoto => id.isNotEmpty;
}

/// Merchant registration: mirrors the website partner portal's merchant form
/// with the customer app's visual language. Collects only merchant-specific
/// information (owner, shop, documents, addresses, payout account, consent)
/// and uploads compressed photos to the Worker media store.
class RegistrationScreen extends StatefulWidget {
  const RegistrationScreen({super.key, this.initialPhone, this.application});

  final String? initialPhone;
  final MfApplication? application;

  @override
  State<RegistrationScreen> createState() => _RegistrationScreenState();
}

class _RegistrationScreenState extends State<RegistrationScreen> {
  final ScrollController _scroll = ScrollController();

  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _nid = TextEditingController();
  final _email = TextEditingController();
  final _shopName = TextEditingController();
  final _tradeNo = TextEditingController();
  final _presentLine = TextEditingController();
  final _permLine = TextEditingController();
  final _accName = TextEditingController();
  final _accNumber = TextEditingController();
  final _accBank = TextEditingController();
  final _notes = TextEditingController();

  String _category = '';
  String _presentArea = '';
  String _permArea = '';
  String _accMethod = 'bkash';
  DateTime? _faceAt;
  bool _agree = false;
  bool _sameAddress = false;

  final _nidFront = _PhotoSlot();
  final _nidBack = _PhotoSlot();
  final _selfie = _PhotoSlot();
  final _tradePhoto = _PhotoSlot();
  final List<_PhotoSlot> _shopPhotos = [];

  bool _busy = false;
  String? _error;
  List<MfPartnerIssue> _issues = const [];

  bool get _editing => widget.application != null;

  @override
  void initState() {
    super.initState();
    final app = widget.application;
    if (app != null) {
      _fillFrom(app);
    } else if (widget.initialPhone != null && widget.initialPhone!.trim().isNotEmpty) {
      _phone.text = displayPhone(widget.initialPhone!);
    }
  }

  @override
  void dispose() {
    _scroll.dispose();
    for (final c in [_name, _phone, _nid, _email, _shopName, _tradeNo, _presentLine, _permLine, _accName, _accNumber, _accBank, _notes]) {
      c.dispose();
    }
    super.dispose();
  }

  void _fillFrom(MfApplication app) {
    String s(Object? v) => v == null ? '' : v.toString();
    final d = app.data;
    _name.text = s(d['ownerName']);
    _phone.text = displayPhone(s(d['phone']));
    _nid.text = s(d['nidNumber']);
    _email.text = s(d['email']);
    _shopName.text = s(d['shopName']);
    _tradeNo.text = s(d['tradeLicenceNo']);
    final pres = mfMap(d['presentAddress']);
    final perm = mfMap(d['permanentAddress']);
    _presentArea = s(pres['areaId']);
    _presentLine.text = s(pres['line']);
    _permArea = s(perm['areaId']);
    _permLine.text = s(perm['line']);
    final acc = mfMap(d['account']);
    final method = s(acc['method']);
    _accMethod = ['bkash', 'nagad', 'bank'].contains(method) ? method : 'bkash';
    _accName.text = s(acc['name']);
    _accNumber.text = s(acc['number']);
    _accBank.text = s(acc['bankName']);
    _notes.text = s(d['notes']);
    _category = s(d['category']);
    _agree = d['agreeTerms'] == true;
    final face = s(d['faceReadyAt']);
    _faceAt = DateTime.tryParse(face);
    _nidFront.id = s(d['nidFront']);
    _nidBack.id = s(d['nidBack']);
    _selfie.id = s(d['selfiePhoto']);
    _tradePhoto.id = s(d['tradeLicencePhoto']);
    if (d['shopPhotos'] is List) {
      for (final it in d['shopPhotos'] as List) {
        final id = s(it);
        if (id.isNotEmpty && _shopPhotos.length < 4) _shopPhotos.add(_PhotoSlot(id: id));
      }
    }
  }

  bool get _anyUploading =>
      _nidFront.uploading || _nidBack.uploading || _selfie.uploading || _tradePhoto.uploading || _shopPhotos.any((p) => p.uploading);

  // ------------------------------ photos ---------------------------------
  Future<ImageSource?> _chooseSource() {
    final state = AppScope.read(context);
    return showMfSheet<ImageSource>(
      context: context,
      builder: (ctx) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 2, 16, 16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            MfSheetHeader(title: state.t('regPhotoPickTitle'), onClose: () => Navigator.pop(ctx)),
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

  Future<void> _pickInto(_PhotoSlot slot) async {
    if (_busy || slot.uploading) return;
    final state = AppScope.read(context);
    final source = await _chooseSource();
    if (source == null || !mounted) return;
    setState(() => slot.uploading = true);
    try {
      final out = await pickAndUploadPhoto(source: source, api: state.api);
      if (!mounted) return;
      setState(() {
        slot.id = out.id;
        slot.preview = out.bytes;
        slot.uploading = false;
      });
    } on MerchantPhotoException catch (e) {
      if (!mounted) return;
      setState(() => slot.uploading = false);
      if (e.code == 'cancelled') return;
      showMfToast(context, _photoErrorText(state, e), tone: MfToastTone.error);
    } catch (_) {
      if (!mounted) return;
      setState(() => slot.uploading = false);
      showMfToast(context, state.t('unknownError'), tone: MfToastTone.error);
    }
  }

  Future<void> _addShopPhoto() async {
    if (_busy || _shopPhotos.length >= 4) return;
    final state = AppScope.read(context);
    final source = await _chooseSource();
    if (source == null || !mounted) return;
    final placeholder = _PhotoSlot()..uploading = true;
    setState(() => _shopPhotos.add(placeholder));
    try {
      final out = await pickAndUploadPhoto(source: source, api: state.api);
      if (!mounted) return;
      setState(() {
        placeholder.id = out.id;
        placeholder.preview = out.bytes;
        placeholder.uploading = false;
      });
    } on MerchantPhotoException catch (e) {
      if (!mounted) return;
      setState(() => _shopPhotos.remove(placeholder));
      if (e.code == 'cancelled') return;
      showMfToast(context, _photoErrorText(state, e), tone: MfToastTone.error);
    } catch (_) {
      if (!mounted) return;
      setState(() => _shopPhotos.remove(placeholder));
      showMfToast(context, state.t('unknownError'), tone: MfToastTone.error);
    }
  }

  // ----------------------------- pickers ---------------------------------
  Future<String?> _pickArea(String current) {
    final state = AppScope.read(context);
    return showMfSheet<String>(
      context: context,
      builder: (ctx) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 2, 16, 12),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            MfSheetHeader(title: state.t('regChooseArea'), subtitle: state.t('regDhaka'), onClose: () => Navigator.pop(ctx)),
            const SizedBox(height: 4),
            Flexible(
              child: ListView.separated(
                shrinkWrap: true,
                itemCount: kPartnerAreas.length,
                separatorBuilder: (_, __) => Divider(height: 1, color: context.mfLine),
                itemBuilder: (_, i) {
                  final a = kPartnerAreas[i];
                  final selected = a.id == current;
                  return ListTile(
                    dense: true,
                    leading: Icon(
                      selected ? Icons.radio_button_checked_rounded : Icons.radio_button_off_rounded,
                      color: selected ? MerchantColors.primary : context.mfMuted,
                      size: 20,
                    ),
                    title: Text(a.label(state.isBn), style: context.mfText.bodyMedium?.copyWith(fontWeight: selected ? FontWeight.w700 : FontWeight.w500)),
                    onTap: () => Navigator.pop(ctx, a.id),
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _pickFaceTime() async {
    if (_busy) return;
    final now = DateTime.now();
    final base = _faceAt ?? now.add(const Duration(hours: 1));
    final date = await showDatePicker(
      context: context,
      initialDate: base.isBefore(now) ? now : base,
      firstDate: DateTime(now.year, now.month, now.day),
      lastDate: now.add(const Duration(days: 30)),
    );
    if (date == null || !mounted) return;
    final time = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(base));
    if (time == null || !mounted) return;
    setState(() {
      _faceAt = DateTime(date.year, date.month, date.day, time.hour, time.minute);
      _error = null;
    });
  }

  // ---------------------------- validation -------------------------------
  String? _validate(MerchantState state) {
    final t = state.t;
    if (_anyUploading) return t('errPhotoUploading');
    if (_name.text.trim().length < 2) return t('errOwnerName');
    if (!isValidBdMobile(_phone.text)) return t('errPhone');
    if (!RegExp(r'^\d{10,17}$').hasMatch(_nid.text.trim())) return t('errNid');
    final email = _email.text.trim();
    if (email.isNotEmpty && !RegExp(r'^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$').hasMatch(email)) return t('errEmail');
    if (_shopName.text.trim().length < 2) return t('errShopName');
    if (_category.isEmpty) return t('errCategory');
    if (!_nidFront.hasPhoto) return t('errNidFront');
    if (!_nidBack.hasPhoto) return t('errNidBack');
    if (_shopPhotos.isEmpty) return t('errShopPhotos');
    if (_tradeNo.text.trim().isNotEmpty && !_tradePhoto.hasPhoto) return t('errTradePhoto');
    if (!_selfie.hasPhoto) return t('errSelfie');
    if (_faceAt == null) return t('errFaceTime');
    if (!_editing && _faceAt!.isBefore(DateTime.now().subtract(const Duration(minutes: 1)))) return t('errFaceFuture');
    if (_presentArea.isEmpty || _presentLine.text.trim().length < 6) return t('errAddress');
    if (_permArea.isEmpty || _permLine.text.trim().length < 6) return t('errAddress');
    if (_accName.text.trim().length < 2) return t('errAccName');
    final accNum = _accNumber.text.replaceAll(RegExp(r'[\s-]'), '');
    if (_accMethod == 'bank') {
      if (!RegExp(r'^\d{8,20}$').hasMatch(accNum)) return t('errBankNumber');
      if (_accBank.text.trim().length < 2) return t('errBankName');
    } else if (!isValidBdMobile(accNum)) {
      return t('errAccNumber');
    }
    if (!_agree) return t('errAgree');
    return null;
  }

  static String _faceApi(DateTime d) {
    String p(int n) => n.toString().padLeft(2, '0');
    return '${d.year.toString().padLeft(4, '0')}-${p(d.month)}-${p(d.day)}T${p(d.hour)}:${p(d.minute)}';
  }

  String _faceLabel(MerchantState state, DateTime d) {
    final text = '${d.day.toString().padLeft(2, '0')}/${d.month.toString().padLeft(2, '0')}/${d.year} '
        '${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';
    return digitsFor(state.isBn, text);
  }

  Future<void> _submit() async {
    if (_busy) return;
    final state = AppScope.read(context);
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
    final accNum = _accNumber.text.replaceAll(RegExp(r'[\s-]'), '');
    final data = <String, dynamic>{
      'ownerName': _name.text.trim(),
      'phone': normalizePhoneForApi(_phone.text),
      'nidNumber': _nid.text.trim(),
      'email': _email.text.trim(),
      'shopName': _shopName.text.trim(),
      'category': _category,
      'tradeLicenceNo': _tradeNo.text.trim(),
      'tradeLicencePhoto': _tradePhoto.id,
      'nidFront': _nidFront.id,
      'nidBack': _nidBack.id,
      'selfiePhoto': _selfie.id,
      'shopPhotos': [for (final p in _shopPhotos) if (p.id.isNotEmpty) p.id],
      'faceReadyAt': _faceApi(_faceAt!),
      'notes': _notes.text.trim(),
      'presentAddress': {'areaId': _presentArea, 'line': _presentLine.text.trim()},
      'permanentAddress': {'areaId': _permArea, 'line': _permLine.text.trim()},
      'account': {
        'method': _accMethod,
        'name': _accName.text.trim(),
        'number': accNum,
        'bankName': _accMethod == 'bank' ? _accBank.text.trim() : '',
      },
      'agreeTerms': true,
    };
    setState(() {
      _busy = true;
      _error = null;
      _issues = const [];
    });
    try {
      await state.submitApplication(data);
      if (!mounted) return;
      // Root now shows the status screen (or dashboard if already approved).
      Navigator.of(context).popUntil((r) => r.isFirst);
    } on MerchantApiException catch (e) {
      if (!mounted) return;
      if (e.isAuthError) {
        await state.sessionExpired();
        if (mounted) Navigator.of(context).popUntil((r) => r.isFirst);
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
        _error = issues.isEmpty ? merchantErrorText(state, e) : null;
      });
      if (_scroll.hasClients) {
        _scroll.animateTo(0, duration: const Duration(milliseconds: 280), curve: Curves.easeOutCubic);
      }
      if (issues.isEmpty) showMfToast(context, _error!, tone: MfToastTone.error);
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = state.t('serverError');
      });
    }
  }

  Future<void> _confirmDiscard() async {
    if (_busy) return;
    final state = AppScope.read(context);
    if (_editing) {
      Navigator.of(context).pop();
      return;
    }
    final ok = await showMfConfirm(
      context: context,
      title: state.t('regCancelTitle'),
      message: state.t('regCancelMsg'),
      confirmLabel: state.t('regCancelConfirm'),
      cancelLabel: state.t('cancel'),
      destructive: true,
    );
    if (ok == true && mounted) Navigator.of(context).pop();
  }

  // ------------------------------- build ---------------------------------
  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final isBn = state.isBn;
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _confirmDiscard();
      },
      child: Scaffold(
        body: Column(
          children: [
            MfBandHeader(
              title: state.t(_editing ? 'regEditTitle' : 'registerTitle'),
              subtitle: state.t('registerSub'),
              accent: MerchantColors.primary,
              onBack: _busy ? null : _confirmDiscard,
            ),
            Expanded(
              child: ListView(
                controller: _scroll,
                padding: const EdgeInsets.fromLTRB(16, 14, 16, 30),
                children: [
                  if (_issues.isNotEmpty) ...[
                    _issuesCard(context, state),
                    const SizedBox(height: 12),
                  ],
                  _sectionCard(
                    context,
                    icon: Icons.storefront_rounded,
                    title: state.t('regStepPersonal'),
                    children: [
                      MfTextField(
                        controller: _name,
                        label: '${state.t('regOwnerName')} *',
                        hint: state.t('regOwnerHint'),
                        prefixIcon: Icons.person_outline_rounded,
                        textCapitalization: TextCapitalization.words,
                        maxLength: 60,
                        onChanged: _clearError,
                      ),
                      const SizedBox(height: 10),
                      MfTextField(
                        controller: _phone,
                        label: '${state.t('regPhone')} *',
                        hint: state.t('phoneHint'),
                        prefixIcon: Icons.phone_iphone_rounded,
                        keyboardType: TextInputType.phone,
                        maxLength: 16,
                        inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9+\s\-]'))],
                        onChanged: _clearError,
                      ),
                      const SizedBox(height: 10),
                      MfTextField(
                        controller: _nid,
                        label: '${state.t('regNid')} *',
                        hint: state.t('regNidHint'),
                        prefixIcon: Icons.badge_outlined,
                        keyboardType: TextInputType.number,
                        maxLength: 17,
                        inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                        onChanged: _clearError,
                      ),
                      const SizedBox(height: 10),
                      MfTextField(
                        controller: _email,
                        label: state.t('regEmailOpt'),
                        hint: state.t('regEmailHint'),
                        prefixIcon: Icons.mail_outline_rounded,
                        keyboardType: TextInputType.emailAddress,
                        maxLength: 120,
                        onChanged: _clearError,
                      ),
                      const SizedBox(height: 10),
                      MfTextField(
                        controller: _shopName,
                        label: '${state.t('regShopName')} *',
                        hint: state.t('regShopHint'),
                        prefixIcon: Icons.store_mall_directory_outlined,
                        textCapitalization: TextCapitalization.words,
                        maxLength: 60,
                        onChanged: _clearError,
                      ),
                      const SizedBox(height: 14),
                      _fieldLabel(context, '${state.t('regCategory')} *'),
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
                      MfTextField(
                        controller: _tradeNo,
                        label: state.t('regTradeOpt'),
                        hint: state.t('regTradeHint'),
                        prefixIcon: Icons.receipt_long_outlined,
                        maxLength: 40,
                        textCapitalization: TextCapitalization.characters,
                        onChanged: (_) => setState(() => _error = null),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  _sectionCard(
                    context,
                    icon: Icons.photo_camera_back_rounded,
                    title: state.t('regStepDocs'),
                    children: [
                      MfNotice(icon: Icons.info_outline_rounded, message: state.t('regPhotoHelp')),
                      const SizedBox(height: 12),
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Expanded(
                            child: _PhotoTile(
                              label: '${state.t('regNidFront')} *',
                              slot: _nidFront,
                              onPick: () => _pickInto(_nidFront),
                              onRemove: _busy || _nidFront.uploading
                                  ? null
                                  : () => setState(() {
                                        _nidFront
                                          ..id = ''
                                          ..preview = null;
                                      }),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: _PhotoTile(
                              label: '${state.t('regNidBack')} *',
                              slot: _nidBack,
                              onPick: () => _pickInto(_nidBack),
                              onRemove: _busy || _nidBack.uploading
                                  ? null
                                  : () => setState(() {
                                        _nidBack
                                          ..id = ''
                                          ..preview = null;
                                      }),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Expanded(
                            child: _PhotoTile(
                              label: '${state.t('regSelfie')} *',
                              slot: _selfie,
                              onPick: () => _pickInto(_selfie),
                              onRemove: _busy || _selfie.uploading
                                  ? null
                                  : () => setState(() {
                                        _selfie
                                          ..id = ''
                                          ..preview = null;
                                      }),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: _PhotoTile(
                              label: _tradeNo.text.trim().isEmpty ? state.t('regTradePhoto') : '${state.t('regTradePhoto')} *',
                              slot: _tradePhoto,
                              onPick: () => _pickInto(_tradePhoto),
                              onRemove: _busy || _tradePhoto.uploading
                                  ? null
                                  : () => setState(() {
                                        _tradePhoto
                                          ..id = ''
                                          ..preview = null;
                                      }),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 14),
                      _fieldLabel(context, state.t('regShopPhotos')),
                      const SizedBox(height: 8),
                      if (_shopPhotos.isNotEmpty)
                        GridView.builder(
                          shrinkWrap: true,
                          physics: const NeverScrollableScrollPhysics(),
                          itemCount: _shopPhotos.length,
                          gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                            crossAxisCount: 2,
                            mainAxisSpacing: 10,
                            crossAxisSpacing: 10,
                            childAspectRatio: 1.35,
                          ),
                          itemBuilder: (_, i) {
                            final slot = _shopPhotos[i];
                            return _PhotoTile(
                              label: '${i + 1}',
                              slot: slot,
                              onPick: () => _pickInto(slot),
                              onRemove: _busy || slot.uploading
                                  ? null
                                  : () => setState(() => _shopPhotos.removeAt(i)),
                            );
                          },
                        ),
                      if (_shopPhotos.length < 4) ...[
                        if (_shopPhotos.isNotEmpty) const SizedBox(height: 10),
                        OutlinedButton.icon(
                          onPressed: _busy || _anyUploading ? null : _addShopPhoto,
                          icon: const Icon(Icons.add_a_photo_outlined, size: 18),
                          label: Text(state.t('regShopPhotoAdd')),
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size.fromHeight(48),
                            foregroundColor: MerchantColors.primary,
                            side: BorderSide(color: MerchantColors.primary.withValues(alpha: 0.5)),
                          ),
                        ),
                      ],
                    ],
                  ),
                  const SizedBox(height: 12),
                  _sectionCard(
                    context,
                    icon: Icons.location_on_outlined,
                    title: state.t('regStepAddress'),
                    children: [
                      _AreaField(
                        label: '${state.t('regPresentArea')} *',
                        value: _presentArea,
                        onTap: _busy
                            ? null
                            : () async {
                                final id = await _pickArea(_presentArea);
                                if (id != null && mounted) setState(() => _presentArea = id);
                              },
                      ),
                      const SizedBox(height: 10),
                      MfTextField(
                        controller: _presentLine,
                        label: '${state.t('regPresentLine')} *',
                        hint: state.t('regPresentLineHint'),
                        prefixIcon: Icons.home_outlined,
                        maxLines: 2,
                        maxLength: 180,
                        onChanged: (_) => setState(() => _error = null),
                      ),
                      const SizedBox(height: 8),
                      _CheckRow(
                        value: _sameAddress,
                        onChanged: _busy
                            ? null
                            : (v) => setState(() {
                                  _sameAddress = v;
                                  if (v) {
                                    _permArea = _presentArea;
                                    _permLine.text = _presentLine.text;
                                  }
                                }),
                        label: state.t('regSameAddress'),
                      ),
                      const SizedBox(height: 10),
                      _AreaField(
                        label: '${state.t('regPermanentArea')} *',
                        value: _permArea,
                        onTap: _busy
                            ? null
                            : () async {
                                final id = await _pickArea(_permArea);
                                if (id != null && mounted) setState(() => _permArea = id);
                              },
                      ),
                      const SizedBox(height: 10),
                      MfTextField(
                        controller: _permLine,
                        label: '${state.t('regPermanentLine')} *',
                        hint: state.t('regPermanentLineHint'),
                        prefixIcon: Icons.location_city_outlined,
                        maxLines: 2,
                        maxLength: 180,
                        onChanged: (_) => setState(() => _error = null),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  _sectionCard(
                    context,
                    icon: Icons.verified_user_outlined,
                    title: state.t('regFaceTime'),
                    children: [
                      MfNotice(icon: Icons.info_outline_rounded, message: state.t('regFaceHelp')),
                      const SizedBox(height: 12),
                      OutlinedButton.icon(
                        onPressed: _busy ? null : _pickFaceTime,
                        icon: const Icon(Icons.event_available_rounded, size: 18),
                        label: Text(_faceAt == null ? state.t('regFacePick') : _faceLabel(state, _faceAt!)),
                        style: OutlinedButton.styleFrom(
                          minimumSize: const Size.fromHeight(48),
                          foregroundColor: MerchantColors.primary,
                          side: BorderSide(color: MerchantColors.primary.withValues(alpha: 0.5)),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  _sectionCard(
                    context,
                    icon: Icons.account_balance_wallet_outlined,
                    title: state.t('regStepPayout'),
                    children: [
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          for (final m in const ['bkash', 'nagad', 'bank'])
                            MfChip(
                              label: payoutMethodText(state, m),
                              selected: _accMethod == m,
                              accent: MerchantColors.primary,
                              onTap: _busy ? null : () => setState(() => _accMethod = m),
                            ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      MfTextField(
                        controller: _accName,
                        label: '${state.t('regAccName')} *',
                        hint: state.t('regAccNameHint'),
                        prefixIcon: Icons.person_outline_rounded,
                        textCapitalization: TextCapitalization.words,
                        maxLength: 60,
                        onChanged: (_) => setState(() => _error = null),
                      ),
                      const SizedBox(height: 10),
                      MfTextField(
                        controller: _accNumber,
                        label: _accMethod == 'bank' ? '${state.t('regBankNumber')} *' : '${state.t('regAccNumber')} *',
                        hint: _accMethod == 'bank' ? '0123456789' : state.t('phoneHint'),
                        prefixIcon: Icons.numbers_rounded,
                        keyboardType: TextInputType.number,
                        maxLength: 21,
                        inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9\s\-]'))],
                        onChanged: (_) => setState(() => _error = null),
                      ),
                      if (_accMethod == 'bank') ...[
                        const SizedBox(height: 10),
                        MfTextField(
                          controller: _accBank,
                          label: '${state.t('regBankName')} *',
                          hint: state.t('regBankNameHint'),
                          prefixIcon: Icons.account_balance_outlined,
                          maxLength: 60,
                          onChanged: (_) => setState(() => _error = null),
                        ),
                      ],
                    ],
                  ),
                  const SizedBox(height: 12),
                  _sectionCard(
                    context,
                    icon: Icons.fact_check_outlined,
                    title: state.t('regStepConsent'),
                    children: [
                      MfTextField(
                        controller: _notes,
                        label: state.t('regNotesOpt'),
                        hint: state.t('regNotesHint'),
                        prefixIcon: Icons.notes_rounded,
                        maxLines: 3,
                        maxLength: 300,
                      ),
                      const SizedBox(height: 6),
                      _CheckRow(
                        value: _agree,
                        onChanged: _busy ? null : (v) => setState(() => _agree = v),
                        label: state.t('regAgreeText'),
                      ),
                      const SizedBox(height: 12),
                      _feesCard(context, state),
                    ],
                  ),
                  const SizedBox(height: 16),
                  if (_error != null) ...[
                    MfErrorLine(message: _error!),
                    const SizedBox(height: 10),
                  ],
                  MfButton(
                    label: state.t(_busy ? 'regSubmitting' : (_editing ? 'regResubmit' : 'regSubmit')),
                    icon: Icons.send_rounded,
                    loading: _busy,
                    onPressed: _busy ? null : _submit,
                  ),
                  const SizedBox(height: 8),
                  Text(
                    state.t('regSubmitNote'),
                    textAlign: TextAlign.center,
                    style: context.mfText.bodySmall?.copyWith(fontSize: 11.5, color: context.mfMuted, height: 1.5),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  void _clearError(String _) {
    if (_error != null || _issues.isNotEmpty) {
      setState(() {
        _error = null;
        _issues = const [];
      });
    }
  }

  Widget _fieldLabel(BuildContext context, String text) => Text(
        text,
        style: context.mfText.labelLarge?.copyWith(fontSize: 13.5, fontWeight: FontWeight.w700, color: context.mfInk),
      );

  Widget _sectionCard(BuildContext context, {required IconData icon, required String title, required List<Widget> children}) {
    return MfSectionCard(
      padding: const EdgeInsets.fromLTRB(14, 14, 14, 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Container(
                width: 32,
                height: 32,
                decoration: BoxDecoration(
                  color: MerchantColors.primary.withValues(alpha: context.isDark ? 0.24 : 0.11),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(icon, size: 18, color: MerchantColors.primary),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(title, style: context.mfText.titleMedium?.copyWith(fontSize: 15.5, fontWeight: FontWeight.w700)),
              ),
            ],
          ),
          const SizedBox(height: 14),
          ...children,
        ],
      ),
    );
  }

  Widget _issuesCard(BuildContext context, MerchantState state) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: context.isDark ? const Color(0xFF3A1A1D) : MfColors.redSoft,
        borderRadius: BorderRadius.circular(MfRadii.l),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.error_outline_rounded, size: 18, color: MfColors.red),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  state.t('statusIssuesTitle'),
                  style: context.mfText.titleSmall?.copyWith(fontWeight: FontWeight.w700, color: context.isDark ? const Color(0xFFFFB4BA) : const Color(0xFF9B1C27)),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          for (final it in _issues)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Text(
                '• ${issueText(state, it)}',
                style: context.mfText.bodySmall?.copyWith(height: 1.45, color: context.isDark ? const Color(0xFFFFB4BA) : const Color(0xFF9B1C27)),
              ),
            ),
        ],
      ),
    );
  }

  Widget _feesCard(BuildContext context, MerchantState state) {
    final isBn = state.isBn;
    final fees = state.fees;
    final feeText = '${moneyFor(isBn, fees.payoutFeeBdt)}${fees.payoutFeePct > 0 ? ' + ${pctFor(isBn, fees.payoutFeePct)}' : ''}';
    final schedule = isBn ? fees.payoutScheduleBn : fees.payoutScheduleEn;
    final note = isBn ? fees.noteBn : fees.noteEn;
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: context.mfSurface2,
        borderRadius: BorderRadius.circular(MfRadii.m),
        border: Border.all(color: context.mfLine),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const Icon(Icons.percent_rounded, size: 17, color: MerchantColors.primary),
              const SizedBox(width: 8),
              Expanded(
                child: Text(state.t('regFeesTitle'), style: context.mfText.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              for (final c in fees.categories)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                  decoration: BoxDecoration(
                    color: context.mfSurface,
                    borderRadius: BorderRadius.circular(MfRadii.pill),
                    border: Border.all(color: context.mfLine),
                  ),
                  child: Text(
                    '${isBn ? c.nameBn : c.nameEn} ${pctFor(isBn, c.pct)}',
                    style: context.mfText.bodySmall?.copyWith(fontSize: 11.5),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 6),
          MfInfoRow(label: state.t('regFeesPayout'), value: feeText),
          MfInfoRow(label: state.t('regFeesMinPayout'), value: moneyFor(isBn, fees.minPayoutBdt)),
          if (schedule.isNotEmpty) MfInfoRow(label: state.t('regFeesPayoutSchedule'), value: schedule),
          if (note.isNotEmpty) ...[
            const SizedBox(height: 4),
            Text(note, style: context.mfText.bodySmall?.copyWith(fontSize: 12, color: context.mfMuted, height: 1.45)),
          ],
        ],
      ),
    );
  }
}

class _AreaField extends StatelessWidget {
  const _AreaField({required this.label, required this.value, this.onTap});

  final String label;
  final String value;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          style: context.mfText.labelLarge?.copyWith(fontSize: 13.5, fontWeight: FontWeight.w700, color: context.mfInk),
        ),
        const SizedBox(height: 6),
        Material(
          color: context.mfSurface,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(MfRadii.m),
            side: BorderSide(color: context.mfLineStrong, width: 1.1),
          ),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: onTap,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 13),
              child: Row(
                children: [
                  Icon(Icons.location_on_outlined, size: 19, color: context.mfMuted),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      value.isEmpty ? state.t('regChooseArea') : areaLabel(state, value),
                      style: context.mfText.bodyLarge?.copyWith(
                        fontSize: 15,
                        color: value.isEmpty ? context.mfMuted : context.mfInk,
                        fontWeight: value.isEmpty ? FontWeight.w400 : FontWeight.w600,
                      ),
                    ),
                  ),
                  Icon(Icons.expand_more_rounded, size: 21, color: context.mfMuted),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }
}

class _CheckRow extends StatelessWidget {
  const _CheckRow({required this.value, required this.label, this.onChanged});

  final bool value;
  final String label;
  final ValueChanged<bool>? onChanged;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onChanged == null ? null : () => onChanged!(!value),
      borderRadius: BorderRadius.circular(MfRadii.s),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SizedBox(
              width: 28,
              height: 28,
              child: Checkbox(
                value: value,
                onChanged: onChanged == null ? null : (v) => onChanged!(v ?? false),
                activeColor: MerchantColors.primary,
                visualDensity: VisualDensity.compact,
                materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Padding(
                padding: const EdgeInsets.only(top: 3),
                child: Text(label, style: context.mfText.bodySmall?.copyWith(fontSize: 12.5, height: 1.5, color: context.mfInkSoft)),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _PhotoTile extends StatelessWidget {
  const _PhotoTile({
    required this.label,
    required this.slot,
    required this.onPick,
    this.onRemove,
  });

  final String label;
  final _PhotoSlot slot;
  final VoidCallback onPick;
  final VoidCallback? onRemove;

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final dark = context.isDark;
    final has = slot.hasPhoto;
    Widget? image;
    if (slot.preview != null) {
      image = Image.memory(slot.preview!, fit: BoxFit.cover, width: double.infinity, height: double.infinity, gaplessPlayback: true);
    } else if (has) {
      image = Image.network(
        mediaUrl(state, slot.id),
        fit: BoxFit.cover,
        width: double.infinity,
        height: double.infinity,
        errorBuilder: (_, __, ___) => Center(child: Icon(Icons.image_outlined, color: context.mfMuted)),
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: context.mfText.labelSmall?.copyWith(fontSize: 11.5, fontWeight: FontWeight.w600, color: context.mfInkSoft),
        ),
        const SizedBox(height: 5),
        AspectRatio(
          aspectRatio: 1.45,
          child: Material(
            color: context.mfSurface2,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(MfRadii.m),
              side: BorderSide(color: has ? MerchantColors.primary.withValues(alpha: 0.55) : context.mfLineStrong, width: 1.1),
            ),
            clipBehavior: Clip.antiAlias,
            child: InkWell(
              onTap: slot.uploading ? null : onPick,
              child: Stack(
                fit: StackFit.expand,
                children: [
                  if (slot.uploading)
                    Center(
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.3)),
                          const SizedBox(height: 6),
                          Text(state.t('regPhotoUploading'), style: context.mfText.bodySmall?.copyWith(fontSize: 10.5, color: context.mfMuted)),
                        ],
                      ),
                    )
                  else if (image != null)
                    image
                  else
                    Center(
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(Icons.add_a_photo_outlined, size: 24, color: dark ? MerchantColors.primary : MfColors.brand),
                          const SizedBox(height: 4),
                          Text(
                            state.t('productPhotoPick'),
                            style: context.mfText.bodySmall?.copyWith(fontSize: 11, color: context.mfMuted),
                          ),
                        ],
                      ),
                    ),
                  if (has && !slot.uploading)
                    Positioned(
                      right: 4,
                      top: 4,
                      child: Material(
                        color: Colors.black.withValues(alpha: 0.55),
                        shape: const CircleBorder(),
                        clipBehavior: Clip.antiAlias,
                        child: InkWell(
                          onTap: onRemove,
                          child: const Padding(
                            padding: EdgeInsets.all(5),
                            child: Icon(Icons.close_rounded, size: 15, color: Colors.white),
                          ),
                        ),
                      ),
                    ),
                  if (has && !slot.uploading)
                    Positioned(
                      left: 6,
                      bottom: 6,
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                        decoration: BoxDecoration(color: MfColors.success, borderRadius: BorderRadius.circular(MfRadii.pill)),
                        child: const Icon(Icons.check_rounded, size: 13, color: Colors.white),
                      ),
                    ),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }
}
