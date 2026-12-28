/* Meera Foodi — offline catalogue and reference data (no mock/demo entries). */
(function () {
  "use strict";

  var CATS = {
    biryani: ["Biryani", "বিরিয়ানি"],
    rice: ["Rice & Polao", "ভাত ও পোলাও"],
    burger: ["Burgers", "বার্গার"],
    wrap: ["Wraps", "র‍্যাপ"],
    pizza: ["Pizza", "পিজ্জা"],
    pasta: ["Pasta", "পাস্তা"],
    sweets: ["Sweets", "মিষ্টি"],
    bakery: ["Bakery", "বেকারি"],
    drinks: ["Drinks", "পানীয়"],
    dessert: ["Dessert", "ডেজার্ট"],
    sides: ["Sides", "সাইড"],
    grocery: ["Grocery", "মুদি"],
    dairy: ["Dairy & Eggs", "দুধ ও ডিম"],
    veggies: ["Vegetables", "সবজি"],
    fruits: ["Fruits", "ফল"],
    meat: ["Meat & Fish", "মাছ ও মাংস"],
    snacks: ["Snacks", "স্ন্যাকস"],
    home: ["Home Care", "হোম কেয়ার"],
    personal: ["Personal Care", "পার্সোনাল কেয়ার"],
    audio: ["Audio", "অডিও"],
    power: ["Power", "পাওয়ার"],
    accessories: ["Accessories", "অ্যাক্সেসরিজ"],
    wearables: ["Wearables", "ওয়্যারেবলস"],
    men: ["Men", "পুরুষ"],
    women: ["Women", "নারী"],
    footwear: ["Footwear", "জুতা"],
    medicine: ["Medicine", "ঔষধ"],
    health: ["Health", "স্বাস্থ্য"],
    baby: ["Baby Care", "বেবি কেয়ার"],
    devices: ["Devices", "ডিভাইস"]
  };

  var STORES = [
    s("meera-kitchen", "food", "Meera Kitchen", "মীরা কিচেন", "🍛", "#D62839", "#F4A300", 4.8, 1240, [25, 35], 40, "Dhanmondi, Dhaka", "ধানমন্ডি, ঢাকা", ["Kacchi", "Bengali", "Biryani"], ["কাচ্চি", "বাঙালি", "বিরিয়ানি"], "20% off up to ৳120", "২০% ছাড় সর্বোচ্চ ৳১২০", true),
    s("dhanmondi-biryani", "food", "Dhanmondi Biryani House", "ধানমন্ডি বিরিয়ানি হাউস", "🍗", "#7A1F2B", "#D62839", 4.7, 860, [30, 40], 50, "Mohammadpur, Dhaka", "মোহাম্মদপুর, ঢাকা", ["Biryani", "Tehari", "Kabab"], ["বিরিয়ানি", "তেহারি", "কাবাব"], "Free borhani on ৳600+", "৳৬০০+ অর্ডারে ফ্রি বোরহানি", true),
    s("burger-corner", "food", "Burger Corner", "বার্গার কর্নার", "🍔", "#F4A300", "#D62839", 4.5, 420, [20, 30], 45, "Kalabagan, Dhaka", "কলাবাগান, ঢাকা", ["Burger", "Fast food", "Fries"], ["বার্গার", "ফাস্ট ফুড", "ফ্রাই"], "Free fries on ৳500+", "৳৫০০+ অর্ডারে ফ্রি ফ্রাই", true),
    s("pizza-pasta", "food", "Pizza & Pasta Co.", "পিজ্জা অ্যান্ড পাস্তা কো.", "🍕", "#B91C1C", "#F97316", 4.6, 510, [30, 45], 60, "Gulshan, Dhaka", "গুলশান, ঢাকা", ["Pizza", "Pasta", "Dessert"], ["পিজ্জা", "পাস্তা", "ডেজার্ট"], "Buy 1 get 1 on 10\" pizza", "১০\" পিজ্জায় ১টি কিনলে ১টি ফ্রি", false),
    s("meera-sweets", "food", "Meera Sweets & Bakery", "মীরা সুইটস অ্যান্ড বেকারি", "🎂", "#DB2777", "#F4A300", 4.7, 640, [25, 40], 35, "Dhanmondi, Dhaka", "ধানমন্ডি, ঢাকা", ["Sweets", "Cake", "Snacks"], ["মিষ্টি", "কেক", "নাস্তা"], "5% off on ৳500+", "৳৫০০+ অর্ডারে ৫% ছাড়", false),
    s("fresh-bazar", "grocery", "Fresh Bazar", "ফ্রেশ বাজার", "🥬", "#083D2E", "#1E8A68", 4.6, 730, [20, 30], 30, "Dhanmondi, Dhaka", "ধানমন্ডি, ঢাকা", ["Rice", "Oil", "Vegetables"], ["চাল", "তেল", "সবজি"], "Save ৳40 on ৳800+", "৳৮০০+ এ ৳৪০ সাশ্রয়", true),
    s("daily-shop", "grocery", "Daily Shop", "ডেইলি শপ", "🛒", "#0B4F3C", "#3B8F78", 4.4, 290, [25, 35], 35, "Jigatola, Dhaka", "জিগাতলা, ঢাকা", ["Essentials", "Snacks", "Home"], ["নিত্যপ্রয়োজনীয়", "স্ন্যাকস", "হোম"], "", "", false),
    s("gadget-hub", "shop", "Gadget Hub", "গ্যাজেট হাব", "🎧", "#1E293B", "#64748B", 4.6, 315, [40, 60], 60, "New Market, Dhaka", "নিউ মার্কেট, ঢাকা", ["Audio", "Chargers", "Accessories"], ["অডিও", "চার্জার", "অ্যাক্সেসরিজ"], "10% off on earbuds", "ইয়ারবাডসে ১০% ছাড়", false),
    s("deshi-fashion", "shop", "Deshi Fashion", "দেশি ফ্যাশন", "👘", "#4C1D95", "#A78BFA", 4.4, 190, [45, 60], 60, "Gulshan, Dhaka", "গুলশান, ঢাকা", ["Panjabi", "Saree", "Casual"], ["পাঞ্জাবি", "শাড়ি", "ক্যাজুয়াল"], "Festive collection live", "উৎসব কালেকশন লাইভ", false),
    s("pharma-life", "pharmacy", "Pharma Life", "ফার্মা লাইফ", "💊", "#0369A1", "#38BDF8", 4.7, 122, [30, 45], 40, "Dhanmondi, Dhaka", "ধানমন্ডি, ঢাকা", ["Medicine", "Health", "Baby care"], ["ঔষধ", "স্বাস্থ্য", "বেবি কেয়ার"], "", "", false)
  ];

  var PRODUCTS = [
    // Meera Kitchen
    p("mk-1", "meera-kitchen", "biryani", "Kacchi Biryani", "কাচ্চি বিরিয়ানি", 320, "🍛", "Slow-cooked mutton kacchi with fragrant basmati rice.", "সুগন্ধি বাসমতি চালে ধীরে রান্না করা খাসির কাচ্চি।", [[0, "Regular", "রেগুলার"], [160, "Large", "লার্জ"]], "best"),
    p("mk-2", "meera-kitchen", "rice", "Chicken Roast", "চিকেন রোস্ট", 180, "🍗", "Home-style chicken roast in rich gravy.", "ঘরোয়া স্টাইলে ঘন গ্রেভিতে চিকেন রোস্ট।"),
    p("mk-3", "meera-kitchen", "drinks", "Borhani", "বোরহানি", 60, "🥛", "Chilled spiced yogurt drink.", "ঠান্ডা মসলাদার দইয়ের পানীয়।"),
    p("mk-4", "meera-kitchen", "dessert", "Firni", "ফিরনি", 80, "🍮", "Creamy rice pudding in a clay cup.", "মাটির পাত্রে ক্রিমি ফিরনি।"),
    p("mk-5", "meera-kitchen", "rice", "Chicken Khichuri", "চিকেন খিচুড়ি", 220, "🍲", "Warm khichuri with tender chicken.", "নরম চিকেন দিয়ে গরম খিচুড়ি।"),
    p("mk-6", "meera-kitchen", "rice", "Morog Polao", "মোরগ পোলাও", 260, "🍗", "Aromatic polao with deshi chicken.", "দেশি মুরগির সুগন্ধি মোরগ পোলাও।", null, "popular"),
    p("mk-7", "meera-kitchen", "biryani", "Beef Tehari", "বিফ তেহারি", 300, "🥘", "Spicy beef tehari cooked with mustard oil.", "সরিষার তেলে রান্না ঝাল বিফ তেহারি।"),
    p("mk-8", "meera-kitchen", "sides", "Jali Kabab", "জালি কাবাব", 120, "🍢", "Two pieces of soft seekh kabab.", "দুই পিস নরম জালি কাবাব।"),
    p("mk-9", "meera-kitchen", "sides", "Shami Kabab", "শামী কাবাব", 90, "🥙", "Two deshi shami kababs.", "দুই পিস দেশি শামী কাবাব।"),
    p("mk-10", "meera-kitchen", "rice", "Whole Roast Chicken", "আস্ত রোস্ট মুরগি", 520, "🍖", "Whole roast chicken for the family.", "পরিবারের জন্য আস্ত রোস্ট মুরগি।"),

    // Dhanmondi Biryani House
    p("db-1", "dhanmondi-biryani", "biryani", "Chicken Biryani", "চিকেন বিরিয়ানি", 280, "🍛", "Aromatic chicken biryani with aloo.", "আলুসহ সুগন্ধি চিকেন বিরিয়ানি।", null, "popular"),
    p("db-2", "dhanmondi-biryani", "biryani", "Kacchi Biryani", "কাচ্চি বিরিয়ানি", 340, "🍛", "Traditional mutton kacchi with saffron rice.", "জাফরান চালের ঐতিহ্যবাহী খাসির কাচ্চি।"),
    p("db-3", "dhanmondi-biryani", "biryani", "Beef Tehari", "বিফ তেহারি", 300, "🥘", "Spicy beef tehari cooked with mustard oil.", "সরিষার তেলে রান্না ঝাল বিফ তেহারি।", null, "best"),
    p("db-4", "dhanmondi-biryani", "sides", "Jali Kabab", "জালি কাবাব", 120, "🍢", "Two pieces of soft seekh kabab.", "দুই পিস নরম জালি কাবাব।"),
    p("db-5", "dhanmondi-biryani", "drinks", "Borhani", "বোরহানি", 60, "🥛", "Chilled spiced yogurt drink.", "ঠান্ডা মসলাদার দইয়ের পানীয়।"),
    p("db-6", "dhanmondi-biryani", "dessert", "Firni", "ফিরনি", 70, "🍮", "Creamy rice pudding in a clay cup.", "মাটির পাত্রে ক্রিমি ফিরনি।"),
    p("db-7", "dhanmondi-biryani", "rice", "Chicken Roast", "চিকেন রোস্ট", 190, "🍗", "Slow-cooked roast chicken leg piece.", "ধীরে রান্না রোস্ট চিকেন।"),

    // Burger Corner
    p("bc-1", "burger-corner", "burger", "Chicken Cheese Burger", "চিকেন চিজ বার্গার", 220, "🍔", "Crispy chicken patty, cheese and house sauce.", "ক্রিস্পি চিকেন প্যাটি, চিজ ও হাউস সস।", null, "popular"),
    p("bc-2", "burger-corner", "burger", "Beef Double Burger", "বিফ ডাবল বার্গার", 330, "🍔", "Two smashed beef patties with cheddar.", "দুইটি বিফ প্যাটি ও চেডার চিজের বার্গার।"),
    p("bc-3", "burger-corner", "sides", "French Fries", "ফ্রেঞ্চ ফ্রাই", 110, "🍟", "Golden salted fries.", "সোনালি লবণাক্ত ফ্রেঞ্চ ফ্রাই।", [[0, "Regular", "রেগুলার"], [70, "Large", "লার্জ"]]),
    p("bc-4", "burger-corner", "wrap", "Chilli Chicken Wrap", "চিলি চিকেন র‍্যাপ", 190, "🌯", "Spicy chicken wrap with fresh veggies.", "তাজা সবজিসহ ঝাল চিকেন র‍্যাপ।"),
    p("bc-5", "burger-corner", "drinks", "Cola 300ml", "কোলা ৩০০ মিলি", 60, "🥤", "Chilled 300ml soft drink.", "ঠান্ডা ৩০০ মিলি সফট ড্রিংক।"),
    p("bc-6", "burger-corner", "sides", "Onion Rings", "অনিয়ন রিংস", 130, "🧅", "Crunchy golden onion rings.", "মুচমুচে সোনালি অনিয়ন রিংস।"),
    p("bc-7", "burger-corner", "sides", "Chicken Nuggets", "চিকেন নাগেটস", 180, "🍗", "Juicy chicken nuggets with dip.", "ডিপসহ রসালো চিকেন নাগেটস।", [[0, "6 pcs", "৬ পিস"], [90, "10 pcs", "১০ পিস"]]),
    p("bc-8", "burger-corner", "sides", "Loaded Fries", "লোডেড ফ্রাই", 220, "🍟", "Fries topped with cheese, chicken and sauce.", "চিজ, চিকেন ও সস দিয়ে ভরা ফ্রাই।", null, "best"),

    // Pizza & Pasta Co.
    p("pp-1", "pizza-pasta", "pizza", "Margherita Pizza", "মার্গারিটা পিজ্জা", 420, "🍕", "Classic cheese and tomato pizza.", "ক্লাসিক চিজ ও টমেটো পিজ্জা।", [[0, "7 inch", "৭ ইঞ্চি"], [220, "10 inch", "১০ ইঞ্চি"]]),
    p("pp-2", "pizza-pasta", "pizza", "BBQ Chicken Pizza", "বার্বিকিউ চিকেন পিজ্জা", 540, "🍕", "Smoky BBQ chicken with mozzarella.", "মোজারেলার সাথে স্মোকি বার্বিকিউ চিকেন।", [[0, "10 inch", "১০ ইঞ্চি"], [260, "12 inch", "১২ ইঞ্চি"]], "popular"),
    p("pp-3", "pizza-pasta", "pasta", "Creamy Chicken Pasta", "ক্রিমি চিকেন পাস্তা", 350, "🍝", "Penne in creamy white sauce with chicken.", "চিকেনসহ ক্রিমি হোয়াইট সসের পেনে পাস্তা।"),
    p("pp-4", "pizza-pasta", "sides", "Garlic Bread", "গার্লিক ব্রেড", 150, "🥖", "Toasted bread with garlic butter.", "গার্লিক বাটার দিয়ে টোস্ট করা ব্রেড।"),
    p("pp-5", "pizza-pasta", "dessert", "Chocolate Lava Cake", "চকলেট লাভা কেক", 220, "🍫", "Warm chocolate cake with molten centre.", "গরম চকলেট কেকে গলিত সেন্টার।"),
    p("pp-6", "pizza-pasta", "pasta", "Chicken Lasagna", "চিকেন লাসানিয়া", 480, "🧀", "Baked layers of pasta, chicken and cheese.", "পাস্তা, চিকেন ও চিজের বেক করা লেয়ার।"),

    // Meera Sweets & Bakery
    p("ms-1", "meera-sweets", "sweets", "Rosogolla", "রসগোল্লা", 420, "🍡", "Soft spongy rosogolla in light syrup.", "হালকা রসে নরম স্পঞ্জি রসগোল্লা।", [[0, "1 kg", "১ কেজি"], [-210, "500 g", "৫০০ গ্রাম"]]),
    p("ms-2", "meera-sweets", "sweets", "Kalojam", "কালোজাম", 480, "🍩", "Rich dark kalojam in thick syrup.", "ঘন রসে ভরা কালোজাম।"),
    p("ms-3", "meera-sweets", "sweets", "Mishti Doi", "মিষ্টি দই", 160, "🍮", "Creamy caramelised sweet yogurt, 4 cups.", "ক্রিমি ক্যারামেলাইজড মিষ্টি দই, ৪ কাপ।"),
    p("ms-4", "meera-sweets", "bakery", "Birthday Cake", "জন্মদিনের কেক", 650, "🎂", "Fresh cream celebration cake made to order.", "অর্ডারে তৈরি ফ্রেশ ক্রিম সেলিব্রেশন কেক।", [[0, "1 lb", "১ পাউন্ড"], [600, "2 lb", "২ পাউন্ড"]], "popular"),
    p("ms-5", "meera-sweets", "bakery", "Chicken Patty", "চিকেন প্যাটি", 80, "🥟", "Flaky pastry filled with spiced chicken.", "মসলাদার চিকেন ভরা মুচমুচে প্যাটি।"),
    p("ms-6", "meera-sweets", "bakery", "Vegetable Roll", "ভেজিটেবল রোল", 60, "🌯", "Crispy roll with fresh vegetables.", "তাজা সবজি ভরা ক্রিস্পি রোল।"),
    p("ms-7", "meera-sweets", "bakery", "Butter Croissant", "বাটার ক্রোয়াসাঁ", 120, "🥐", "Buttery flaky croissant baked daily.", "প্রতিদিন বেক করা বাটারি ক্রোয়াসাঁ।"),
    p("ms-8", "meera-sweets", "dessert", "Black Forest Slice", "ব্ল্যাক ফরেস্ট স্লাইস", 180, "🍰", "Chocolate sponge, cream and cherry slice.", "চকলেট স্পঞ্জ, ক্রিম ও চেরির স্লাইস।"),

    // Fresh Bazar
    p("fb-1", "fresh-bazar", "grocery", "Miniket Rice 5kg", "মিনিকেট চাল ৫ কেজি", 620, "🌾", "Premium aromatic miniket rice.", "প্রিমিয়াম সুগন্ধি মিনিকেট চাল।", null, "popular"),
    p("fb-2", "fresh-bazar", "grocery", "Soybean Oil", "সয়াবিন তেল", 185, "🫗", "Refined soybean cooking oil.", "রিফাইন্ড সয়াবিন রান্নার তেল।", [[0, "1 L", "১ লিটার"], [180, "2 L", "২ লিটার"], [735, "5 L", "৫ লিটার"]]),
    p("fb-3", "fresh-bazar", "dairy", "Farm Eggs 12pcs", "ফার্মের ডিম ১২ পিস", 150, "🥚", "Fresh farm eggs.", "তাজা ফার্মের ডিম।"),
    p("fb-4", "fresh-bazar", "dairy", "Fresh Milk 1L", "তাজা দুধ ১ লিটার", 95, "🥛", "Pasteurised full-cream milk.", "পাস্তুরাইজড ফুল-ক্রিম দুধ।"),
    p("fb-5", "fresh-bazar", "veggies", "Onion 1kg", "পেঁয়াজ ১ কেজি", 65, "🧅", "Fresh local onions.", "তাজা দেশি পেঁয়াজ।"),
    p("fb-6", "fresh-bazar", "veggies", "Potato 1kg", "আলু ১ কেজি", 45, "🥔", "Fresh local potatoes.", "তাজা দেশি আলু।"),
    p("fb-7", "fresh-bazar", "fruits", "Himsagar Mango 1kg", "হিমসাগর আম ১ কেজি", 120, "🥭", "Sweet seasonal mangoes.", "মিষ্টি মৌসুমি আম।", null, "best"),
    p("fb-8", "fresh-bazar", "veggies", "Green Chilli 250g", "কাঁচা মরিচ ২৫০ গ্রাম", 40, "🌶️", "Fresh green chillies.", "তাজা কাঁচা মরিচ।"),
    p("fb-9", "fresh-bazar", "meat", "Broiler Chicken 1kg", "ব্রয়লার মুরগি ১ কেজি", 230, "🍗", "Fresh dressed broiler chicken.", "তাজা পরিষ্কার ব্রয়লার মুরগি।"),
    p("fb-10", "fresh-bazar", "meat", "Rui Fish 1kg", "রুই মাছ ১ কেজি", 380, "🐟", "Fresh river rui fish, cut and cleaned.", "তাজা রুই মাছ, কাটা ও পরিষ্কার।"),
    p("fb-11", "fresh-bazar", "grocery", "Masoor Dal 1kg", "মসুর ডাল ১ কেজি", 160, "🫘", "Premium red lentils.", "প্রিমিয়াম মসুর ডাল।"),
    p("fb-12", "fresh-bazar", "grocery", "Sugar 1kg", "চিনি ১ কেজি", 135, "🍬", "Fresh white sugar.", "তাজা সাদা চিনি।"),
    p("fb-13", "fresh-bazar", "grocery", "Salt 1kg", "লবণ ১ কেজি", 40, "🧂", "Iodised table salt.", "আয়োডিনযুক্ত খাবার লবণ।"),
    p("fb-14", "fresh-bazar", "veggies", "Tomato 1kg", "টমেটো ১ কেজি", 70, "🍅", "Fresh ripe tomatoes.", "তাজা পাকা টমেটো।"),
    p("fb-15", "fresh-bazar", "veggies", "Cucumber 1kg", "শসা ১ কেজি", 60, "🥒", "Crunchy fresh cucumbers.", "মুচমুচে তাজা শসা।"),

    // Daily Shop
    p("ds-1", "daily-shop", "drinks", "Drinking Water 5L", "খাবার পানি ৫ লিটার", 55, "💧", "Purified drinking water jar.", "বিশুদ্ধ খাবার পানির জার।"),
    p("ds-2", "daily-shop", "grocery", "Premium Tea 400g", "প্রিমিয়াম চা ৪০০ গ্রাম", 240, "🍵", "Strong breakfast tea.", "সকালের জন্য কড়া চা পাতা।"),
    p("ds-3", "daily-shop", "snacks", "Cream Biscuits", "ক্রিম বিস্কুট", 120, "🍪", "Family pack cream biscuits.", "ফ্যামিলি প্যাক ক্রিম বিস্কুট।"),
    p("ds-4", "daily-shop", "home", "Laundry Detergent", "লন্ড্রি ডিটারজেন্ট", 165, "🧺", "Fresh fragrance washing powder.", "সুগন্ধি ওয়াশিং পাউডার।", [[0, "1 kg", "১ কেজি"], [150, "2 kg", "২ কেজি"]]),
    p("ds-5", "daily-shop", "home", "Dishwashing Liquid 500ml", "ডিশওয়াশ লিকুইড ৫০০ মিলি", 110, "🧴", "Powerful grease-cutting liquid.", "শক্তিশালী গ্রিজ-কাটিং লিকুইড।"),
    p("ds-6", "daily-shop", "personal", "Toothpaste 100g", "টুথপেস্ট ১০০ গ্রাম", 95, "🪥", "Fluoride protection toothpaste.", "ফ্লোরাইড প্রটেকশন টুথপেস্ট।"),
    p("ds-7", "daily-shop", "personal", "Shampoo 375ml", "শ্যাম্পু ৩৭৫ মিলি", 420, "🧴", "Smooth and shiny hair shampoo.", "সিল্কি ও ঝলমলে চুলের শ্যাম্পু।"),
    p("ds-8", "daily-shop", "home", "Tissue Box", "টিস্যু বক্স", 70, "🧻", "Soft facial tissue, 100 pulls.", "নরম ফেসিয়াল টিস্যু, ১০০ পুল।"),
    p("ds-9", "daily-shop", "snacks", "Instant Noodles 8pcs", "ইনস্ট্যান্ট নুডলস ৮ পিস", 160, "🍜", "Family pack of instant noodles.", "ফ্যামিলি প্যাক ইনস্ট্যান্ট নুডলস।"),

    // Gadget Hub
    p("gh-1", "gadget-hub", "audio", "Wireless Earbuds", "ওয়্যারলেস ইয়ারবাডস", 1490, "🎧", "Bluetooth 5.3 earbuds with charging case.", "চার্জিং কেসসহ ব্লুটুথ ৫.৩ ইয়ারবাডস।", [[0, "White", "সাদা"], [0, "Black", "কালো"]], "popular"),
    p("gh-2", "gadget-hub", "power", "Power Bank 10000mAh", "পাওয়ার ব্যাংক ১০০০০mAh", 1290, "🔋", "Fast-charging portable battery.", "ফাস্ট-চার্জিং পোর্টেবল ব্যাটারি।"),
    p("gh-3", "gadget-hub", "accessories", "USB-C Cable 1m", "ইউএসবি-সি কেবল ১ মিটার", 220, "🔌", "Braided fast-charge cable.", "ব্রেইডেড ফাস্ট-চার্জ কেবল।"),
    p("gh-4", "gadget-hub", "audio", "Bluetooth Speaker", "ব্লুটুথ স্পিকার", 1890, "🔊", "Punchy sound with 12-hour battery.", "১২ ঘণ্টা ব্যাটারির পাওয়ারফুল সাউন্ড।"),
    p("gh-5", "gadget-hub", "wearables", "Smart Watch", "স্মার্ট ওয়াচ", 2990, "⌚", "AMOLED display, health tracking and calls.", "অ্যামোলেড ডিসপ্লে, হেলথ ট্র্যাকিং ও কল।", null, "new"),
    p("gh-6", "gadget-hub", "accessories", "Phone Case", "ফোন কেস", 250, "📱", "Shockproof slim protective case.", "শকপ্রুফ স্লিম প্রটেক্টিভ কেস।"),
    p("gh-7", "gadget-hub", "power", "Fast Charger 33W", "ফাস্ট চার্জার ৩৩W", 690, "⚡", "33W USB-C wall charger.", "৩৩W ইউএসবি-সি ওয়াল চার্জার।"),
    p("gh-8", "gadget-hub", "accessories", "Memory Card 64GB", "মেমোরি কার্ড ৬৪জিবি", 750, "💾", "Class 10 microSD card for photos and apps.", "ছবি ও অ্যাপের জন্য ক্লাস ১০ মাইক্রোএসডি কার্ড।"),

    // Deshi Fashion
    p("df-1", "deshi-fashion", "men", "Cotton Panjabi", "কটন পাঞ্জাবি", 1290, "👘", "Breathable handloom cotton panjabi.", "আরামদায়ক তাঁতের কটন পাঞ্জাবি।", [[0, "M", "M"], [0, "L", "L"], [0, "XL", "XL"]], "popular"),
    p("df-2", "deshi-fashion", "women", "Jamdani Saree", "জামদানি শাড়ি", 2490, "🥻", "Elegant handwoven jamdani.", "মার্জিত হাতে বোনা জামদানি।"),
    p("df-3", "deshi-fashion", "men", "Everyday T-Shirt", "এভরিডে টি-শার্ট", 490, "👕", "Soft cotton crew-neck tee.", "নরম কটন ক্রু-নেক টি-শার্ট।", [[0, "M", "M"], [0, "L", "L"], [0, "XL", "XL"]]),
    p("df-4", "deshi-fashion", "men", "Denim Pants", "ডেনিম প্যান্ট", 1290, "👖", "Stretchable slim-fit denim.", "স্ট্রেচেবল স্লিম-ফিট ডেনিম।", [[0, "30", "30"], [0, "32", "32"], [0, "34", "34"], [0, "36", "36"]]),
    p("df-5", "deshi-fashion", "men", "Polo Shirt", "পোলো শার্ট", 690, "👔", "Cotton piqué polo shirt.", "কটন পিকে পোলো শার্ট।", [[0, "M", "M"], [0, "L", "L"], [0, "XL", "XL"]]),
    p("df-6", "deshi-fashion", "women", "Ladies Kurti", "লেডিস কুর্তি", 990, "👗", "Printed cotton kurti for daily wear.", "প্রতিদিনের জন্য প্রিন্টেড কটন কুর্তি।", [[0, "S", "S"], [0, "M", "M"], [0, "L", "L"]]),
    p("df-7", "deshi-fashion", "footwear", "Leather Sandal", "লেদার স্যান্ডেল", 1490, "🩴", "Comfortable genuine leather sandal.", "আরামদায়ক আসল চামড়ার স্যান্ডেল।", [[0, "40", "40"], [0, "41", "41"], [0, "42", "42"], [0, "43", "43"]]),
    p("df-8", "deshi-fashion", "men", "Premium Panjabi", "প্রিমিয়াম পাঞ্জাবি", 1890, "🧥", "Embroidered festive panjabi.", "এমব্রয়ডারি করা উৎসবের পাঞ্জাবি।", [[0, "M", "M"], [0, "L", "L"], [0, "XL", "XL"]], "new"),

    // Pharma Life
    p("pl-1", "pharma-life", "medicine", "Paracetamol 500mg (10)", "প্যারাসিটামল ৫০০মি.গ্রা. (১০)", 30, "💊", "Pain and fever relief tablets.", "ব্যথা ও জ্বরের জন্য ট্যাবলেট।"),
    p("pl-2", "pharma-life", "medicine", "Oral Saline", "ওরস্যালাইন", 25, "🧂", "Oral rehydration salts sachet.", "খাবার স্যালাইন।"),
    p("pl-3", "pharma-life", "medicine", "Antacid Syrup 120ml", "অ্যান্টাসিড সিরাপ ১২০ মিলি", 120, "🧪", "Fast relief from acidity and heartburn.", "অম্লতা ও বুকজ্বালায় দ্রুত আরাম।"),
    p("pl-4", "pharma-life", "health", "Vitamin C Tablets", "ভিটামিন সি ট্যাবলেট", 180, "💊", "Daily immunity support, 30 tablets.", "দৈনিক ইমিউনিটি সাপোর্ট, ৩০ ট্যাবলেট।"),
    p("pl-5", "pharma-life", "health", "Hand Sanitizer 100ml", "হ্যান্ড স্যানিটাইজার ১০০ মিলি", 85, "🧴", "70% alcohol germ protection.", "৭০% অ্যালকোহল জীবাণু সুরক্ষা।"),
    p("pl-6", "pharma-life", "baby", "Baby Diapers 20pcs", "বেবি ডায়াপার ২০ পিস", 520, "👶", "Soft absorbent pants, medium size.", "নরম শোষক প্যান্ট, মিডিয়াম সাইজ।"),
    p("pl-7", "pharma-life", "devices", "Digital Thermometer", "ডিজিটাল থার্মোমিটার", 250, "🌡️", "Fast and accurate temperature reading.", "দ্রুত ও নির্ভুল তাপমাত্রা পরিমাপ।"),
    p("pl-8", "pharma-life", "health", "Face Mask 10pcs", "ফেস মাস্ক ১০ পিস", 90, "😷", "3-ply disposable protective masks.", "৩-প্লাই ডিসপোজেবল প্রটেক্টিভ মাস্ক।"),
    p("pl-9", "pharma-life", "health", "Bandage Roll", "ব্যান্ডেজ রোল", 45, "🩹", "Sterile cotton gauze roll.", "স্টেরিল কটন গজ রোল।")
  ];

  function s(id, service, en, bn, emoji, c1, c2, rating, reviews, eta, fee, areaEn, areaBn, tagsEn, tagsBn, promoEn, promoBn, featured) {
    return { id: id, service: service, en: en, bn: bn, emoji: emoji, c1: c1, c2: c2, rating: rating, reviews: reviews, eta: eta, fee: fee, areaEn: areaEn, areaBn: areaBn, tagsEn: tagsEn, tagsBn: tagsBn, promoEn: promoEn, promoBn: promoBn, featured: featured };
  }
  function p(id, storeId, cat, en, bn, price, emoji, descEn, descBn, variants, tag) {
    return { id: id, storeId: storeId, cat: cat, en: en, bn: bn, price: price, emoji: emoji, descEn: descEn, descBn: descBn, variants: variants || null, tag: tag || null };
  }

  var SERVICES = [
    { id: "food", bn: "খাবার", en: "Food", emoji: "🍛", route: "#/stores?service=food", c1: "#FFE7E3", c2: "#FFD2C4", dark1: "#3A1B16", dark2: "#2A1310" },
    { id: "grocery", bn: "গ্রোসারি", en: "Grocery", emoji: "🥬", route: "#/stores?service=grocery", c1: "#E2F5EA", c2: "#C8EBD6", dark1: "#122C21", dark2: "#0D2119" },
    { id: "shop", bn: "শপিং", en: "Shopping", emoji: "🛍️", route: "#/stores?service=shop", c1: "#EEE9FF", c2: "#DDD3FF", dark1: "#211C3A", dark2: "#17132A" },
    { id: "ride", bn: "রাইড", en: "Ride", emoji: "🏍️", route: "#/ride", c1: "#FFF1D6", c2: "#FFE2AE", dark1: "#33260E", dark2: "#241B09" },
    { id: "parcel", bn: "পার্সেল", en: "Parcel", emoji: "📦", route: "#/parcel", c1: "#E0F0FF", c2: "#C6E2FF", dark1: "#10263B", dark2: "#0B1C2C" },
    { id: "custom", bn: "কাস্টম", en: "Custom", emoji: "✨", route: "#/custom", c1: "#FFE6F1", c2: "#FFCEE4", dark1: "#371727", dark2: "#27111C" }
  ];

  var SERVICE_LABELS = {
    food: ["Food", "খাবার"],
    grocery: ["Grocery", "গ্রোসারি"],
    shop: ["Shopping", "শপিং"],
    pharmacy: ["Pharmacy", "ফার্মা"]
  };

  var OFFERS = [
    { code: "MEERA20", kind: "percent", value: 20, cap: 120, min: 299, c1: "#D62839", c2: "#F4A300", emoji: "🎉", titleEn: "20% off your order", titleBn: "২০% ছাড় সব অর্ডারে", descEn: "Get 20% off up to ৳120 on food, grocery and shopping orders over ৳299.", descBn: "৳২৯৯+ খাবার, গ্রোসারি ও শপিং অর্ডারে ২০% ছাড়, সর্বোচ্চ ৳১২০।" },
    { code: "FREEDEL", kind: "delivery", value: 0, cap: 0, min: 499, c1: "#083D2E", c2: "#1E8A68", emoji: "🛵", titleEn: "Free delivery", titleBn: "ফ্রি ডেলিভারি", descEn: "Delivery fee is on us when your cart crosses ৳499.", descBn: "কার্ট ৳৪৯৯ ছাড়ালে ডেলিভারি চার্জ আমাদের পক্ষ থেকে ফ্রি।" },
    { code: "FLAT50", kind: "flat", value: 50, cap: 0, min: 599, c1: "#4C1D95", c2: "#A78BFA", emoji: "💸", titleEn: "Flat ৳50 off", titleBn: "সরাসরি ৳৫০ ছাড়", descEn: "Flat ৳50 discount on orders of ৳599 or more.", descBn: "৳৫৯৯ বা তার বেশি অর্ডারে সরাসরি ৳৫০ ছাড়।" }
  ];

  var AREAS = [
    ["dhanmondi", "Dhanmondi", "ধানমন্ডি", 23.7461, 90.3742],
    ["mohammadpur", "Mohammadpur", "মোহাম্মদপুর", 23.7639, 90.3589],
    ["kalabagan", "Kalabagan", "কলাবাগান", 23.7481, 90.3817],
    ["jigatola", "Jigatola", "জিগাতলা", 23.7419, 90.3712],
    ["gulshan", "Gulshan", "গুলশান", 23.7925, 90.4078],
    ["banani", "Banani", "বনানী", 23.7937, 90.4026],
    ["uttara", "Uttara", "উত্তরা", 23.8759, 90.3795],
    ["mirpur", "Mirpur", "মিরপুর", 23.8223, 90.3654],
    ["badda", "Badda", "বাড্ডা", 23.7805, 90.4268],
    ["rampura", "Rampura", "রামপুরা", 23.7619, 90.4199],
    ["motijheel", "Motijheel", "মতিঝিল", 23.7330, 90.4172],
    ["old-dhaka", "Old Dhaka", "পুরান ঢাকা", 23.7104, 90.4074],
    ["khilgaon", "Khilgaon", "খিলগাঁও", 23.7517, 90.4258],
    ["shyamoli", "Shyamoli", "শ্যামলী", 23.7740, 90.3650],
    ["bashundhara", "Bashundhara", "বসুন্ধরা", 23.8195, 90.4278],
    ["new-market", "New Market", "নিউ মার্কেট", 23.7337, 90.3840],
    ["farmgate", "Farmgate", "ফার্মগেট", 23.7560, 90.3900],
    ["green-road", "Green Road", "গ্রিন রোড", 23.7520, 90.3860],
    ["elephant-road", "Elephant Road", "এলিফ্যান্ট রোড", 23.7380, 90.3860],
    ["demra", "Demra", "ডেমরা", 23.7150, 90.4850]
  ];

  var VEHICLES = {
    bike: { bn: "বাইক", en: "Bike", emoji: "🏍️", base: 40, perKm: 14, speed: 26, seats: 1, tagBn: "দ্রুততম ও সাশ্রয়ী", tagEn: "Fastest & cheapest" },
    cng: { bn: "সিএনজি", en: "CNG", emoji: "🛺", base: 70, perKm: 22, speed: 20, seats: 3, tagBn: "সাশ্রয়ী ও আরামদায়ক", tagEn: "Affordable & comfy" },
    car: { bn: "কার", en: "Car", emoji: "🚗", base: 120, perKm: 32, speed: 24, seats: 4, tagBn: "পরিবারের জন্য আরামদায়ক", tagEn: "Comfort for the family" }
  };

  var DRIVERS = {
    bike: [
      { bn: "রফিক হাসান", en: "Rafiq Hasan", modelBn: "বাজাজ পালসার ১৫০", modelEn: "Bajaj Pulsar 150", plate: "ঢাকা মেট্রো-হ ১২-৩৪৫৬", rating: 4.9, trips: 1280 },
      { bn: "সাইফুল ইসলাম", en: "Saiful Islam", modelBn: "হোন্ডা স্পন্দন ১২৫", modelEn: "Honda Spandan 125", plate: "ঢাকা মেট্রো-হ ১১-৮৯০২", rating: 4.8, trips: 940 },
      { bn: "মেহেদী হাসান", en: "Mehedi Hasan", modelBn: "টিভিএস মেট্রো প্লাস", modelEn: "TVS Metro Plus", plate: "ঢাকা মেট্রো-হ ১৩-৫১২৭", rating: 4.7, trips: 760 }
    ],
    cng: [
      { bn: "আব্দুল করিম", en: "Abdul Karim", modelBn: "বাজাজ সিএনজি (লাল)", modelEn: "Bajaj CNG (Red)", plate: "ঢাকা মেট্রো-থ ১১-৪৫৬৭", rating: 4.8, trips: 1520 },
      { bn: "জাহাঙ্গীর আলম", en: "Jahangir Alam", modelBn: "টিভিএস সিএনজি (সবুজ)", modelEn: "TVS CNG (Green)", plate: "ঢাকা মেট্রো-থ ১২-২৩৪৫", rating: 4.7, trips: 1100 }
    ],
    car: [
      { bn: "কামরুল ইসলাম", en: "Kamrul Islam", modelBn: "টয়োটা করোলা (সিলভার)", modelEn: "Toyota Corolla (Silver)", plate: "ঢাকা মেট্রো-গ ১৪-৩৩-৮৮", rating: 4.9, trips: 890 },
      { bn: "নাসির উদ্দিন", en: "Nasir Uddin", modelBn: "হোন্ডা সিটি (সাদা)", modelEn: "Honda City (White)", plate: "ঢাকা মেট্রো-গ ১৫-৬৭-২১", rating: 4.8, trips: 720 }
    ]
  };

  var PARCEL_TYPES = [
    { id: "document", bn: "ডকুমেন্ট", en: "Documents", emoji: "📄", base: 70, descBn: "ফাইল, চিঠি ও কাগজপত্র", descEn: "Files, letters and paperwork" },
    { id: "food", bn: "খাবার", en: "Food", emoji: "🍱", base: 90, descBn: "ঘরে রান্না বা প্যাকেট করা খাবার", descEn: "Home-cooked or packed food" },
    { id: "gift", bn: "গিফট", en: "Gift", emoji: "🎁", base: 100, descBn: "ফুল, কেক ও উপহার সামগ্রী", descEn: "Flowers, cakes and presents" },
    { id: "other", bn: "অন্যান্য", en: "Other", emoji: "📦", base: 85, descBn: "ছোট পার্সেল ও অন্যান্য জিনিস", descEn: "Small parcels and other items" }
  ];

  var CUSTOM_CATS = [
    { id: "cake", bn: "কেক ও মিষ্টি", en: "Cake & Sweets", emoji: "🎂" },
    { id: "flowers", bn: "ফুল ও উপহার", en: "Flowers & Gifts", emoji: "💐" },
    { id: "grocery", bn: "বাজার ও মুদি", en: "Bazaar & Grocery", emoji: "🛒" },
    { id: "medicine", bn: "ঔষধ ও স্বাস্থ্য", en: "Medicine & Health", emoji: "💊" },
    { id: "electronics", bn: "ইলেকট্রনিক্স", en: "Electronics", emoji: "🔌" },
    { id: "other", bn: "অন্যান্য", en: "Other", emoji: "✨" }
  ];

  var ORDER_STEPS = [
    ["placed", 0], ["confirmed", 12], ["preparing", 25], ["ready", 45], ["rider_assigned", 55], ["picked_up", 68], ["on_the_way", 78], ["delivered", 120]
  ];
  var RIDE_STEPS = [
    ["searching", 0], ["accepted", 8], ["arriving", 18], ["arrived", 30], ["started", 40], ["completed", 72], ["paid", 78]
  ];
  var PARCEL_STEPS = [
    ["placed", 0], ["confirmed", 10], ["rider_assigned", 20], ["picked_up", 34], ["on_the_way", 46], ["delivered", 75]
  ];

  window.MF_DATA = {
    CATS: CATS, STORES: STORES, PRODUCTS: PRODUCTS, SERVICES: SERVICES, SERVICE_LABELS: SERVICE_LABELS,
    OFFERS: OFFERS, AREAS: AREAS, VEHICLES: VEHICLES, DRIVERS: DRIVERS, PARCEL_TYPES: PARCEL_TYPES,
    CUSTOM_CATS: CUSTOM_CATS, ORDER_STEPS: ORDER_STEPS, RIDE_STEPS: RIDE_STEPS, PARCEL_STEPS: PARCEL_STEPS
  };
})();
