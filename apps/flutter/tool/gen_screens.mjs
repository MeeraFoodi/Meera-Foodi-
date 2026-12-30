#!/usr/bin/env node
/* Generates the bundled server-driven screen definitions (assets/screens/*.json)
 * from Meera Foodi's own catalogue (apps/mobile/web/data.js + media.js).
 * Run from apps/flutter:  node tool/gen_screens.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, '..');
const webDir = path.resolve(appRoot, '..', 'mobile', 'web');
const outDir = path.join(appRoot, 'assets', 'screens');
fs.mkdirSync(outDir, { recursive: true });

function loadWebFile(file) {
  const code = fs.readFileSync(path.join(webDir, file), 'utf8');
  const sandbox = { window: {}, console };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox;
}

const dataSandbox = loadWebFile('data.js');
const D = dataSandbox.window.MF_DATA;
let MEDIA = null;
try {
  const mediaSandbox = loadWebFile('media.js');
  MEDIA = mediaSandbox.window.MEDIA || mediaSandbox.MEDIA || null;
} catch (e) {
  MEDIA = null;
}
const PRODUCT_IMG = (MEDIA && MEDIA.PRODUCT_IMG) || {};
const STORE_IMG = (MEDIA && MEDIA.STORE_IMG) || {};

const L = (bn, en) => ({ bn, en });
const asset = (p) => (p ? 'assets/' + String(p).replace(/^\/+/, '') : null);
const CAT_EMOJI = {
  biryani: '🍛', rice: '🍚', burger: '🍔', wrap: '🌯', pizza: '🍕', pasta: '🍝', sweets: '🍮', bakery: '🥐',
  drinks: '🥤', dessert: '🍰', sides: '🍟', grocery: '🛒', dairy: '🥛', veggies: '🥬', fruits: '🍎', meat: '🍗',
  snacks: '🍿', home: '🧴', personal: '🧼', audio: '🎧', power: '🔌', accessories: '⌚', wearables: '⌚',
  men: '👕', women: '👗', footwear: '👟', medicine: '💊', health: '💊', baby: '🍼', devices: '📱',
};

const stores = D.STORES;
const products = D.PRODUCTS;
const storeById = Object.fromEntries(stores.map((s) => [s.id, s]));

function storeItem(s) {
  const img = STORE_IMG[s.id];
  return {
    id: s.id,
    name: L(s.bn, s.en),
    subtitle: L((s.tagsBn || []).join(' · '), (s.tagsEn || []).join(' · ')),
    tone: s.c1 || '#C8440B',
    rating: s.rating,
    reviews: s.reviews,
    eta_min: s.eta ? s.eta[0] : null,
    eta_max: s.eta ? s.eta[1] : null,
    fee: typeof s.fee === 'number' ? s.fee : null,
    emoji: s.emoji || '🍽️',
    open: true,
    badge: s.promoBn || s.promoEn ? L(s.promoBn || '', s.promoEn || '') : null,
    ...(img ? { image: asset(img) } : {}),
    action: { type: 'store', ref: s.id },
  };
}

function productItem(p) {
  const s = storeById[p.storeId] || {};
  const img = PRODUCT_IMG[p.id];
  const oldPrice = p.price >= 100 ? Math.round((p.price * 1.18) / 5) * 5 : null;
  return {
    id: p.id,
    title: L(p.bn, p.en),
    subtitle: L(s.bn || '', s.en || ''),
    price: p.price,
    ...(oldPrice ? { old_price: oldPrice } : {}),
    emoji: p.emoji || '🍽️',
    ...(img ? { image: asset(img) } : {}),
    ...(p.tag === 'best' ? { badge: '@@badgeBest' } : p.tag === 'new' ? { badge: '@@badgeNew' } : {}),
    ...(p.tag === 'best' ? {} : {}),
    action: { type: 'product', ref: p.id },
  };
}

function storeIdsOf(service) {
  return new Set(stores.filter((s) => s.service === service).map((s) => s.id));
}

function productsOf(service) {
  const ids = storeIdsOf(service);
  return products.filter((p) => ids.has(p.storeId));
}

function railProducts(service, mode, limit = 8) {
  const all = productsOf(service);
  let list;
  if (mode === 'best') {
    const best = all.filter((p) => p.tag === 'best');
    const popular = all.filter((p) => p.tag === 'popular' && !best.includes(p));
    list = [...best, ...popular, ...all.filter((p) => !best.includes(p) && !popular.includes(p))];
  } else if (mode === 'new') {
    const fresh = all.filter((p) => p.tag === 'new');
    const rest = all.filter((p) => !fresh.includes(p)).slice().reverse();
    list = [...fresh, ...rest];
  } else {
    list = all;
  }
  return list.slice(0, limit).map(productItem);
}

function categoryItems(service, limit = 8) {
  const cats = [];
  for (const p of productsOf(service)) {
    if (p.cat && !cats.includes(p.cat)) cats.push(p.cat);
  }
  return cats.slice(0, limit).map((c) => {
    const label = D.CATS[c] || [c, c];
    return {
      id: c,
      label: L(label[1], label[0]),
      emoji: CAT_EMOJI[c] || '🛍️',
      action: { type: 'module', ref: service, params: { category: c } },
    };
  });
}

const section = (id, type, { variant, appearance, data, see_all } = {}) => ({
  id,
  type,
  ...(variant ? { variant } : {}),
  ...(appearance ? { appearance } : {}),
  data: data || {},
  ...(see_all ? { see_all } : {}),
});

const screen = (name, sections) => ({
  data: { screen: name, version: 2, schema: 1, sections },
});

/* ------------------------------- HOME ------------------------------- */
const home = screen('home', [
  section('main_header', 'header_search', {
    variant: 'greeting',
    appearance: { background: '#C8440B', padding_top: 6, padding_bottom: 4, texture: 'relief' },
    data: { search_placeholder: '@@searchHint', show_address: true, show_search: true, accent: '#C8440B' },
  }),
  section('modules', 'module_tiles', {
    appearance: { padding_top: 16, padding_bottom: 2 },
    data: {
      title: '@@modulesTitle',
      columns: 2,
      items: [
        { module: 'food', art: 'food', label: '@@mFood', subtitle: '@@mFoodSub', action: { type: 'module', ref: 'food' } },
        { module: 'grocery', art: 'grocery', label: '@@mGrocery', subtitle: '@@mGrocerySub', action: { type: 'module', ref: 'grocery' } },
        { module: 'ride', art: 'ride', label: '@@mRide', subtitle: '@@mRideSub', action: { type: 'module', ref: 'ride' } },
        { module: 'shops', art: 'shops', label: '@@mShops', subtitle: '@@mShopsSub', action: { type: 'module', ref: 'shops' } },
        { module: 'parcel', art: 'parcel', label: '@@mParcel', subtitle: '@@mParcelSub', action: { type: 'module', ref: 'parcel' } },
        { module: 'pharmacy', art: 'pharmacy', label: '@@mPharmacy', subtitle: '@@mPharmacySub', action: { type: 'module', ref: 'pharmacy' } },
      ],
    },
  }),
  section('banners', 'banner_rail', {
    appearance: { padding_top: 18, padding_bottom: 2 },
    data: {
      title: '@@bannersTitle',
      items: [
        { title: '@@b1Title', subtitle: '@@b1Sub', cta: '@@b1Cta', tone: '#15803D', image: 'assets/art/module_grocery.png', action: { type: 'module', ref: 'grocery' } },
        { title: '@@b2Title', subtitle: '@@b2Sub', cta: '@@b2Cta', tone: '#1D4ED8', image: 'assets/art/module_ride.png', action: { type: 'module', ref: 'ride' } },
        { title: '@@b3Title', subtitle: '@@b3Sub', cta: '@@b3Cta', tone: '#6D28D9', image: 'assets/art/module_shops.png', action: { type: 'module', ref: 'shops' } },
        { title: '@@b4Title', subtitle: '@@b4Sub', cta: '@@b4Cta', tone: '#B45309', image: 'assets/art/module_parcel.png', action: { type: 'module', ref: 'parcel' } },
        { title: '@@b5Title', subtitle: '@@b5Sub', cta: '@@b5Cta', tone: '#C8440B', image: 'assets/art/module_food.png', action: { type: 'module', ref: 'food' } },
      ],
    },
  }),
  section('categories', 'category_grid', {
    appearance: { padding_top: 18, padding_bottom: 2 },
    data: { title: '@@categoriesTitle', columns: 4, items: categoryItems('food', 8) },
  }),
  section('bestsellers', 'product_rail', {
    appearance: { padding_top: 18, padding_bottom: 2 },
    see_all: { type: 'screen', ref: 'search' },
    data: { title: '@@bestTitle', subtitle: '@@bestSub', accent: '#C8440B', items: railProducts('food', 'best', 8) },
  }),
  section('stores', 'store_list', {
    appearance: { padding_top: 18, padding_bottom: 2 },
    data: {
      title: '@@popularStores',
      subtitle: '@@popularStoresSub',
      items: stores.filter((s) => s.featured).map(storeItem),
    },
  }),
  section('ride_promo', 'promo_block', {
    appearance: { padding_top: 18, padding_bottom: 2 },
    data: {
      title: '@@ridePromoTitle',
      subtitle: '@@ridePromoSub',
      cta: '@@ridePromoCta',
      tone: '#1D4ED8',
      image: 'assets/art/module_ride.png',
      action: { type: 'module', ref: 'ride' },
    },
  }),
  section('services', 'category_grid', {
    appearance: { padding_top: 18, padding_bottom: 24 },
    data: {
      title: '@@moreServices',
      subtitle: '@@moreServicesSub',
      columns: 5,
      items: [
        { label: '@@mWallet', emoji: '👛', action: { type: 'screen', ref: 'wallet' } },
        { label: '@@mFavourites', emoji: '❤️', action: { type: 'screen', ref: 'favourites' } },
        { label: '@@mMessages', emoji: '💬', action: { type: 'screen', ref: 'messages' } },
        { label: '@@mSupport', emoji: '🎧', action: { type: 'screen', ref: 'support' } },
        { label: '@@mOffers', emoji: '🎟️', action: { type: 'screen', ref: 'page.offers' } },
      ],
    },
  }),
]);

/* ---------------------------- MODULES ---------------------------- */
function moduleScreen(key, opts) {
  const { screenName, accent, titleKey, promo, catsTitle, railTitle, moreTitle, storesTitle, storesSub } = opts;
  const svcStores = stores.filter((s) => s.service === key);
  return screen(screenName, [
    section('module_header', 'header_search', {
      variant: 'module',
      appearance: { background: accent, padding_top: 6, padding_bottom: 4, texture: 'relief' },
      data: { title: titleKey, show_address: true, show_search: true, accent },
    }),
    section('module_promo', 'promo_block', {
      appearance: { padding_top: 16, padding_bottom: 2 },
      data: {
        title: promo.title, subtitle: promo.sub, cta: promo.cta, tone: accent,
        image: `assets/art/module_${key === 'shops' ? 'shops' : key}.png`,
        action: { type: 'module', ref: key },
      },
    }),
    section('module_categories', 'category_grid', {
      appearance: { padding_top: 18, padding_bottom: 2 },
      data: { title: catsTitle, columns: 4, items: categoryItems(key, 8) },
    }),
    section('module_best', 'product_rail', {
      appearance: { padding_top: 18, padding_bottom: 2 },
      data: { title: railTitle, accent, items: railProducts(key, 'best', 8) },
    }),
    section('module_stores', 'store_list', {
      appearance: { padding_top: 18, padding_bottom: 2 },
      data: { title: storesTitle, subtitle: storesSub, items: svcStores.map(storeItem) },
    }),
    section('module_more', 'product_rail', {
      appearance: { padding_top: 18, padding_bottom: 24 },
      data: { title: moreTitle, accent, items: railProducts(key, 'new', 8) },
    }),
  ]);
}

const moduleFood = moduleScreen('food', {
  screenName: 'module.food',
  accent: '#C8440B',
  titleKey: '@@mFood',
  promo: { title: '@@foodPromoTitle', sub: '@@foodPromoSub', cta: '@@foodPromoCta' },
  catsTitle: '@@foodCatsTitle',
  railTitle: '@@foodBestTitle',
  moreTitle: '@@foodMoreTitle',
  storesTitle: '@@foodStoresTitle',
  storesSub: '@@foodStoresSub',
});

const moduleGrocery = moduleScreen('grocery', {
  screenName: 'module.grocery',
  accent: '#15803D',
  titleKey: '@@mGrocery',
  promo: { title: '@@groceryPromoTitle', sub: '@@groceryPromoSub', cta: '@@groceryPromoCta' },
  catsTitle: '@@groceryCatsTitle',
  railTitle: '@@groceryBestTitle',
  moreTitle: '@@groceryMoreTitle',
  storesTitle: '@@groceryStoresTitle',
  storesSub: '@@groceryStoresSub',
});

const moduleShops = moduleScreen('shop', {
  screenName: 'module.shops',
  accent: '#6D28D9',
  titleKey: '@@mShops',
  promo: { title: '@@shopsPromoTitle', sub: '@@shopsPromoSub', cta: '@@shopsPromoCta' },
  catsTitle: '@@shopsCatsTitle',
  railTitle: '@@shopsBestTitle',
  moreTitle: '@@shopsMoreTitle',
  storesTitle: '@@shopsStoresTitle',
  storesSub: '@@shopsStoresSub',
});

const modulePharmacy = moduleScreen('pharmacy', {
  screenName: 'module.pharmacy',
  accent: '#0369A1',
  titleKey: '@@mPharmacy',
  promo: { title: '@@pharmacyPromoTitle', sub: '@@pharmacyPromoSub', cta: '@@pharmacyPromoCta' },
  catsTitle: '@@pharmacyCatsTitle',
  railTitle: '@@pharmacyBestTitle',
  moreTitle: '@@pharmacyMoreTitle',
  storesTitle: '@@pharmacyStoresTitle',
  storesSub: '@@pharmacyStoresSub',
});

/* ----------------------------- OFFERS ----------------------------- */
const offers = screen('page.offers', [
  section('offers_header', 'header_search', {
    variant: 'module',
    appearance: { background: '#D62839', padding_top: 6, padding_bottom: 4, texture: 'relief' },
    data: { title: '@@offersTitle', show_address: false, show_search: false, show_back: false, accent: '#D62839' },
  }),
  section('vouchers', 'voucher_list', {
    appearance: { padding_top: 18, padding_bottom: 28 },
    data: {
      items: D.OFFERS.map((o) => ({
        code: o.code,
        kind: o.kind,
        value: o.value,
        cap: o.cap,
        min: o.min,
        c1: o.c1,
        c2: o.c2,
        emoji: o.emoji,
        title: L(o.titleBn, o.titleEn),
        desc: L(o.descBn, o.descEn),
        action: { type: 'offers.apply', ref: o.code },
      })),
    },
  }),
]);

const files = {
  'home.json': home,
  'module.food.json': moduleFood,
  'module.grocery.json': moduleGrocery,
  'module.shops.json': moduleShops,
  'module.pharmacy.json': modulePharmacy,
  'page.offers.json': offers,
};

for (const [name, obj] of Object.entries(files)) {
  fs.writeFileSync(path.join(outDir, name), JSON.stringify(obj, null, 2));
  console.log('wrote', name, obj.data.sections.length, 'sections');
}

/* ------------------------- IMAGE MAP (assets) ------------------------- */
// Product detail, search, cart and favourites screens need the same bundled
// photos that the generated sections reference.
const imagesOut = path.join(appRoot, 'assets', 'data', 'images.json');
const mapAssets = (src) =>
  Object.fromEntries(Object.entries(src).map(([id, p]) => [id, asset(p)]));
fs.writeFileSync(
  imagesOut,
  JSON.stringify({ products: mapAssets(PRODUCT_IMG), stores: mapAssets(STORE_IMG) }, null, 2),
);
console.log('wrote images.json', Object.keys(PRODUCT_IMG).length, 'products,', Object.keys(STORE_IMG).length, 'stores');
