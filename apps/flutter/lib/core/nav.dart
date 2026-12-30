import 'package:flutter/material.dart';
import 'package:meera_screens/meera_screens.dart';
import 'package:meera_ui/meera_ui.dart';

import '../app.dart';
import '../screens/custom_order_screen.dart';
import '../screens/favourites_screen.dart';
import '../screens/location_screen.dart';
import '../screens/messages_screen.dart';
import '../screens/module_screen.dart';
import '../screens/parcel_screen.dart';
import '../screens/product_screen.dart';
import '../screens/ride_screen.dart';
import '../screens/search_screen.dart';
import '../screens/store_screen.dart';
import '../screens/support_screen.dart';
import '../screens/wallet_screen.dart';
import 'ui.dart';

/// Switches the bottom-navigation tab and returns to the shell if a pushed
/// route is currently covering it.
void goTab(BuildContext context, int index) {
  final state = AppScope.read(context);
  state.selectTab(index);
  final nav = Navigator.of(context);
  if (nav.canPop()) {
    nav.popUntil((route) => route.isFirst);
  }
}

Future<T?> _push<T>(BuildContext context, Widget screen) {
  return Navigator.of(context).push<T>(MaterialPageRoute<T>(builder: (_) => screen));
}

Future<void> pushLocation(BuildContext context) async {
  await Navigator.of(context).push<bool>(
    MaterialPageRoute<bool>(
      builder: (_) => LocationScreen(
        onDone: () => Navigator.of(context).pop(true),
      ),
    ),
  );
}

Future<void> pushMessages(BuildContext context) async {
  final state = AppScope.read(context);
  _push(context, MessagesScreen(title: state.t('messagesTitle')));
}

void openModuleScreen(BuildContext context, String key, {Map<String, dynamic>? params}) {
  final category = params?['category']?.toString();
  switch (key) {
    case 'ride':
      _push(context, const RideScreen());
    case 'parcel':
      _push(context, const ParcelScreen());
    case 'custom':
      _push(context, const CustomOrderScreen());
    case 'food':
      _push(context, ModuleScreen(module: 'food', service: 'food', initialCategory: category));
    case 'grocery':
      _push(context, ModuleScreen(module: 'grocery', service: 'grocery', initialCategory: category));
    default:
      _push(context, ModuleScreen(module: key, service: key, initialCategory: category));
  }
}

/// Central dispatcher for every action embedded in the screen JSON.
Future<void> handleMfAction(BuildContext context, MfActionSpec action) async {
  if (action.isNone) return;
  final state = AppScope.read(context);
  switch (action.type) {
    case 'module':
      openModuleScreen(context, action.ref, params: action.params);
    case 'screen':
      switch (action.ref) {
        case 'page.offers':
        case 'offers':
          goTab(context, kTabOffers);
        case 'cart':
          goTab(context, kTabCart);
        case 'orders':
          goTab(context, kTabOrders);
        case 'profile':
        case 'settings':
          goTab(context, kTabProfile);
        case 'home':
          goTab(context, kTabHome);
        case 'wallet':
          _push(context, const WalletScreen());
        case 'favourites':
          _push(context, const FavouritesScreen());
        case 'messages':
        case 'notifications':
          await pushMessages(context);
        case 'support':
          _push(context, const SupportScreen());
        case 'search':
          _push(context, const SearchScreen());
        case 'location':
          await pushLocation(context);
        default:
          // Unknown screens are ignored so newer definitions stay compatible.
          break;
      }
    case 'product':
      _push(context, ProductScreen(productId: action.ref));
    case 'store':
      _push(context, StoreScreen(storeId: action.ref));
    case 'search':
      _push(context, SearchScreen(initialQuery: action.ref == 'open' ? '' : action.ref));
    case 'cart.add':
      final product = state.catalog.product(action.ref);
      final productStore = product == null ? null : state.catalog.store(product.storeId);
      if (productStore != null && !productStore.isOpen) {
        showMfToast(context, state.t('orderStorePaused'), tone: MfToastTone.error);
        break;
      }
      await state.addToCart(action.ref);
      if (context.mounted) {
        showMfToast(context, state.t('itemAdded'), tone: MfToastTone.success);
      }
    case 'cart.remove':
      await state.removeFromCart(action.ref);
    case 'cart.clear':
      await state.clearCart();
    case 'offers.apply':
      // The voucher card has already copied the code to the clipboard.
      break;
    case 'back':
      final nav = Navigator.of(context);
      if (nav.canPop()) {
        nav.pop();
      } else {
        goTab(context, kTabHome);
      }
    default:
      break;
  }
}

/// Shows the honest "coming soon" sheet used by features whose backend is not
/// live yet (checkout, ride booking, parcel booking, wallet top-up).
Future<void> showComingSoonSheet(
  BuildContext context, {
  required String title,
  required String message,
  required String closeLabel,
  IconData icon = Icons.hourglass_top_rounded,
  Color accent = MfColors.brand,
  String? note,
}) {
  return showMfSheet<void>(
    context: context,
    builder: (sheetCtx) => Padding(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 20),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          MfSheetHeader(title: title, onClose: () => Navigator.of(sheetCtx).pop()),
          const SizedBox(height: 8),
          MfComingSoon(title: title, message: message, icon: icon, accent: accent, note: note),
          const SizedBox(height: 12),
          MfButton(label: closeLabel, onPressed: () => Navigator.of(sheetCtx).pop()),
        ],
      ),
    ),
  );
}

/// Pushes an arbitrary screen onto the navigation stack.
Future<T?> pushScreen<T>(BuildContext context, Widget screen) => _push<T>(context, screen);
