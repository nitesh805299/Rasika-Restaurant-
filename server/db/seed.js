const { ADMIN_EMAIL, ADMIN_PASSWORD, KITCHEN_EMAIL, KITCHEN_PASSWORD } = require('../config/env');
const { hashPassword } = require('../utils/security');
const { db, dbBool } = require('./index');

const IMG = {
  chaat: '/images/cat-chaat.jpg',
  chole: '/images/veg-chole.jpg',
  fastfood: '/images/veg-fastfood.jpg',
  tandoor: '/images/veg-tandoor.jpg',
  curry: '/images/veg-paneer-curry.jpg',
  hero: '/images/hero-feast.jpg',
  breads: '/images/cat-breads.jpg',
  biryani: '/images/veg-biryani.jpg',
  thali: '/images/cat-thali.jpg',
  mithai: '/images/cat-mithai.jpg',
  drinks: '/images/cat-drinks.jpg',
};

const MOD_CHAAT = [
  { id: 'extra_chutney', name: 'Extra Mint & Tamarind Chutney', price: 15 },
  { id: 'extra_sev', name: 'Crispy Nylon Sev', price: 20 },
  { id: 'extra_dahi', name: 'Extra Sweet Curd', price: 25 },
];
const MOD_PAV = [
  { id: 'extra_butter', name: 'Amul Butter Cube', price: 25 },
  { id: 'extra_pav', name: 'Extra Butter Pav (2 pcs)', price: 40 },
  { id: 'extra_cheese', name: 'Melted Cheese Topping', price: 40 },
];
const MOD_FAST = [
  { id: 'extra_cheese', name: 'Extra Cheese Slice', price: 35 },
  { id: 'peri_dip', name: 'Smoky Chipotle Dip', price: 25 },
  { id: 'make_combo', name: 'Combo (Fries + Lime Soda)', price: 99 },
];
const MOD_CURRY = [
  { id: 'extra_butter', name: 'Desi Ghee / Butter Tadka', price: 30 },
  { id: 'extra_cream', name: 'Fresh Cream Swirl', price: 25 },
  { id: 'side_raita', name: 'Roasted Jeera Raita', price: 50 },
];
const MOD_BREAD = [{ id: 'extra_ghee', name: 'Extra Desi Ghee Brush', price: 20 }];
const MOD_SWEET = [
  { id: 'gift_box', name: 'Festive Brass-Print Box', price: 40 },
  { id: 'extra_pista', name: 'Roasted Pista & Saffron Garnish', price: 30 },
];
const MOD_DRINK = [
  { id: 'less_sugar', name: 'Less Sugar', price: 0 },
  { id: 'extra_malai', name: 'Rich Malai Top', price: 30 },
];

// EXACTLY 60 PURE VEGETARIAN ITEMS (Delhi Heritage Dining + Chaat + Fast Food + 12 Mithai & Desserts)
const MENU_ITEMS = [
  // 1. Delhi Chaat (7)
  { slug: 'old-delhi-golgappe', name: 'Old Delhi Golgappe (6 pcs)', category: 'Delhi Chaat', station: 'Chaat', jain: 1, best: 1, spicy: 1, price: 90, prep: 5, mods: MOD_CHAAT, img: '/images/dishes/nano-old-delhi-golgappe.jpg', desc: 'Crisp suji & atta puris served with chilled mint-hing jeera water and sweet saunth.' },
  { slug: 'raj-kachori-royal', name: 'Raj Kachori', category: 'Delhi Chaat', station: 'Chaat', jain: 1, best: 1, spicy: 0, price: 165, prep: 7, mods: MOD_CHAAT, img: '/images/dishes/nano-raj-kachori-royal.jpg', desc: 'Giant crisp puri loaded with sprouted moong, bhalla, pomegranate, spiced yogurt & chutneys.' },
  { slug: 'aloo-tikki-chole-chaat', name: 'Chandni Chowk Aloo Tikki', category: 'Delhi Chaat', station: 'Chaat', jain: 0, best: 1, spicy: 1, price: 140, prep: 8, mods: MOD_CHAAT, img: '/images/dishes/nano-aloo-tikki-chole-chaat.jpg', desc: 'Desi ghee crisped potato patties layered with warm chole, dahi, ginger & chutneys.' },
  { slug: 'dahi-bhalla-papdi', name: 'Dahi Bhalla Papdi Chaat', category: 'Delhi Chaat', station: 'Chaat', jain: 1, best: 0, spicy: 0, price: 150, prep: 6, mods: MOD_CHAAT, img: '/images/dishes/nano-dahi-bhalla-papdi.jpg', desc: 'Cloud-soft lentil dumplings & crunchy papdis soaked in silky sweet curd and cumin.' },
  { slug: 'samosa-ragda-chaat', name: 'Samosa Chaat', category: 'Delhi Chaat', station: 'Chaat', jain: 0, best: 0, spicy: 1, price: 110, prep: 6, mods: MOD_CHAAT, img: '/images/dishes/nano-samosa-ragda-chaat.jpg', desc: 'Crushed flaky Punjabi samosa topped with spiced chickpeas, onions & tangy mint chutney.' },
  { slug: 'palak-patta-chaat', name: 'Crispy Palak Patta Chaat', category: 'Delhi Chaat', station: 'Chaat', jain: 1, best: 1, spicy: 0, price: 155, prep: 7, mods: MOD_CHAAT, img: '/images/dishes/nano-palak-patta-chaat.jpg', desc: 'Crisp gram-flour dipped spinach leaves crowned with whipped curd, pomegranate & sev.' },
  { slug: 'matar-kulcha-delhi', name: 'Delhi Matar Kulcha', category: 'Delhi Chaat', station: 'Chaat', jain: 0, best: 0, spicy: 1, price: 145, prep: 8, mods: MOD_PAV, img: '/images/dishes/nano-matar-kulcha-delhi.jpg', desc: 'Tangy white-pea matar tempered with roasted spices, lime & coriander alongside buttered kulchas.' },

  // 2. Fast Food & Quick Bites (10)
  { slug: 'mumbai-butter-pav-bhaji', name: 'Butter Pav Bhaji', category: 'Fast Food', station: 'Fast Food', jain: 1, best: 1, spicy: 1, price: 185, prep: 10, mods: MOD_PAV, img: IMG.chaat, desc: 'Slow-mashed spiced vegetables topped with melting butter and two toasted brioche pavs.' },
  { slug: 'old-delhi-chole-bhature', name: 'Old Delhi Chole Bhature', category: 'Fast Food', station: 'Fast Food', jain: 0, best: 1, spicy: 1, price: 195, prep: 10, mods: [{ id: 'extra_bhatura', name: 'Extra Bhatura (1 pc)', price: 50 }, { id: 'extra_pickle', name: 'Spiced Carrot Pickle', price: 20 }], img: IMG.chole, desc: 'Two golden puffy bhaturas beside dark Punjabi chole, ginger juliennes & carrot pickle.' },
  { slug: 'crispy-aloo-tikki-burger', name: 'Crispy Aloo Tikki Cheese Burger', category: 'Fast Food', station: 'Fast Food', jain: 0, best: 1, spicy: 0, price: 155, prep: 10, mods: MOD_FAST, img: IMG.fastfood, desc: 'Toasted brioche bun with crisp herb patty, melted cheddar, lettuce & smoky chutney mayo.' },
  { slug: 'honey-chilli-potato', name: 'Crispy Honey Chilli Potato', category: 'Fast Food', station: 'Fast Food', jain: 0, best: 1, spicy: 1, price: 210, prep: 12, mods: MOD_FAST, img: IMG.fastfood, desc: 'Wok-tossed crunchy potato fingers glazed in roasted sesame, honey & chilli garlic.' },
  { slug: 'peri-peri-masala-fries', name: 'Peri-Peri Masala Fries', category: 'Fast Food', station: 'Fast Food', jain: 1, best: 0, spicy: 1, price: 135, prep: 8, mods: MOD_FAST, img: IMG.fastfood, desc: 'Hand-cut golden fries dusted with house peri-peri masala and served with garlic dip.' },
  { slug: 'veg-hakka-noodles', name: 'Wok Veg Hakka Noodles', category: 'Fast Food', station: 'Fast Food', jain: 1, best: 0, spicy: 1, price: 225, prep: 12, mods: [{ id: 'extra_veg', name: 'Grilled Paneer Cubes', price: 60 }, { id: 'schezwan_side', name: 'Schezwan Sauce Dip', price: 30 }], img: IMG.fastfood, desc: 'High-flame tossed noodles with crunchy bell peppers, cabbage, scallions & light soy.' },
  { slug: 'paneer-tikka-kathi-roll', name: 'Paneer Tikka Kathi Roll', category: 'Fast Food', station: 'Fast Food', jain: 1, best: 1, spicy: 1, price: 215, prep: 10, mods: MOD_FAST, img: IMG.tandoor, desc: 'Smoky tandoor paneer wrapped inside flaky paratha with mint mayo & pickled onion.' },
  { slug: 'veg-manchurian-dry', name: 'Crispy Veg Manchurian (Dry)', category: 'Fast Food', station: 'Fast Food', jain: 0, best: 1, spicy: 1, price: 220, prep: 12, mods: MOD_FAST, img: IMG.fastfood, desc: 'Crisp vegetable dumplings tossed in savory ginger-garlic soy reduction & spring onions.' },
  { slug: 'veg-spring-rolls', name: 'Golden Veg Spring Rolls (6 pcs)', category: 'Fast Food', station: 'Fast Food', jain: 0, best: 0, spicy: 0, price: 185, prep: 10, mods: MOD_FAST, img: IMG.fastfood, desc: 'Paper-thin crisp rolls packed with spiced cabbage, carrot & glass noodles.' },
  { slug: 'tandoori-paneer-flatbread', name: 'Tandoori Paneer Kulcha Pizza', category: 'Fast Food', station: 'Fast Food', jain: 1, best: 0, spicy: 1, price: 275, prep: 14, mods: MOD_FAST, img: IMG.breads, desc: 'Artisan kulcha crust topped with makhani sauce, charred paneer tikka, peppers & mozzarella.' },

  // 3. Tandoor Starters (6)
  { slug: 'tandoori-paneer-tikka', name: 'Tandoori Paneer Tikka', category: 'Tandoor Starters', station: 'Tandoor', jain: 1, best: 1, spicy: 1, price: 295, prep: 15, mods: MOD_CURRY, img: IMG.tandoor, desc: 'Char-grilled malai paneer marinated in hung curd, Kashmiri chilli & ajwain with peppers.' },
  { slug: 'hara-bhara-kebab', name: 'Hara Bhara Kebab (6 pcs)', category: 'Tandoor Starters', station: 'Tandoor', jain: 1, best: 0, spicy: 0, price: 245, prep: 12, mods: MOD_CHAAT, img: IMG.tandoor, desc: 'Crisp emerald medallions of fresh spinach, sweet green peas & roasted cashews.' },
  { slug: 'malai-paneer-tikka', name: 'Malai Paneer Tikka', category: 'Tandoor Starters', station: 'Tandoor', jain: 1, best: 1, spicy: 0, price: 315, prep: 15, mods: MOD_CURRY, img: IMG.tandoor, desc: 'Velvety mild cottage cheese kissed with cardamom, cashew cream & smoky clay oven char.' },
  { slug: 'dahi-ke-sholey', name: 'Dahi Ke Sholey (Delhi Classic)', category: 'Tandoor Starters', station: 'Tandoor', jain: 1, best: 1, spicy: 0, price: 265, prep: 12, mods: MOD_CHAAT, img: IMG.fastfood, desc: 'Crispy golden bread rolls bursting with spiced hung yogurt, peppers & fresh herbs.' },
  { slug: 'stuffed-tandoori-mushroom', name: 'Stuffed Tandoori Mushroom', category: 'Tandoor Starters', station: 'Tandoor', jain: 0, best: 0, spicy: 1, price: 285, prep: 14, mods: MOD_CURRY, img: IMG.tandoor, desc: 'Button mushrooms stuffed with herb paneer & roasted in smoky mustard yogurt marinade.' },
  { slug: 'dahi-kebab-awadhi', name: 'Awadhi Dahi Kebab', category: 'Tandoor Starters', station: 'Tandoor', jain: 1, best: 0, spicy: 0, price: 275, prep: 12, mods: MOD_CHAAT, img: IMG.tandoor, desc: 'Delicate pan-seared melt-in-mouth hung curd patties perfumed with cardamom & ginger.' },

  // 4. Main Course & Curries (8)
  { slug: 'rasika-dal-makhani', name: 'Dal Makhani (18-Hr Slow Cooked)', category: 'Main Course', station: 'Kitchen', jain: 1, best: 1, spicy: 0, price: 285, prep: 10, mods: MOD_CURRY, img: IMG.hero, desc: 'Whole black urad lentils simmered overnight over charcoal embers with white butter & cream.' },
  { slug: 'paneer-butter-masala', name: 'Paneer Butter Masala', category: 'Main Course', station: 'Kitchen', jain: 1, best: 1, spicy: 0, price: 325, prep: 12, mods: MOD_CURRY, img: IMG.curry, desc: 'Soft artisan paneer folded into velvety tomato-cashew gravy finished with kasuri methi.' },
  { slug: 'kadai-paneer', name: 'Kadai Paneer', category: 'Main Course', station: 'Kitchen', jain: 1, best: 0, spicy: 1, price: 315, prep: 14, mods: MOD_CURRY, img: IMG.curry, desc: 'Hand-pounded coriander & red chilli masala tossed with paneer, capsicum & smoky tomatoes.' },
  { slug: 'malai-kofta', name: 'Shahi Malai Kofta', category: 'Main Course', station: 'Kitchen', jain: 1, best: 1, spicy: 0, price: 335, prep: 15, mods: MOD_CURRY, img: IMG.hero, desc: 'Melt-in-mouth khoya and pistachio dumplings resting in silky saffron-almond gravy.' },
  { slug: 'dal-tadka-ghee', name: 'Yellow Dal Tadka', category: 'Main Course', station: 'Kitchen', jain: 1, best: 0, spicy: 1, price: 225, prep: 10, mods: MOD_CURRY, img: IMG.hero, desc: 'Heirloom toor dal tempered with desi ghee, cumin, hing & crackling dried red chillies.' },
  { slug: 'palak-paneer-lahsooni', name: 'Palak Paneer', category: 'Main Course', station: 'Kitchen', jain: 1, best: 0, spicy: 0, price: 295, prep: 12, mods: MOD_CURRY, img: IMG.curry, desc: 'Fresh blanched spinach purée simmered with farm cottage cheese & subtle nutmeg.' },
  { slug: 'amritsari-chana-masala', name: 'Amritsari Chana Masala', category: 'Main Course', station: 'Kitchen', jain: 1, best: 0, spicy: 1, price: 245, prep: 10, mods: MOD_CURRY, img: IMG.chole, desc: 'Slow-cooked chickpeas infused with roasted tea leaves, anardana & toasted whole spices.' },
  { slug: 'subz-diwani-handi', name: 'Subz Diwani Handi', category: 'Main Course', station: 'Kitchen', jain: 1, best: 0, spicy: 0, price: 275, prep: 13, mods: MOD_CURRY, img: IMG.hero, desc: 'Seasonal market vegetables simmered gently in rich spinach-cashew & aromatic spice gravy.' },

  // 5. Indian Breads (6)
  { slug: 'garlic-butter-naan', name: 'Garlic Butter Naan', category: 'Indian Breads', station: 'Tandoor', jain: 0, best: 1, spicy: 0, price: 85, prep: 7, mods: MOD_BREAD, img: IMG.breads, desc: 'Blistered tandoor naan brushed generously with roasted garlic butter & fresh cilantro.' },
  { slug: 'butter-naan', name: 'Butter Naan', category: 'Indian Breads', station: 'Tandoor', jain: 1, best: 0, spicy: 0, price: 70, prep: 6, mods: MOD_BREAD, img: IMG.breads, desc: 'Soft pillowy leavened clay-oven bread glazed with cultured salted butter.' },
  { slug: 'laccha-paratha', name: 'Flaky Laccha Paratha', category: 'Indian Breads', station: 'Tandoor', jain: 1, best: 1, spicy: 0, price: 80, prep: 8, mods: MOD_BREAD, img: IMG.breads, desc: 'Multi-layered crisp whole-wheat spiral bread baked golden in the tandoor.' },
  { slug: 'amritsari-paneer-kulcha', name: 'Amritsari Paneer Kulcha', category: 'Indian Breads', station: 'Tandoor', jain: 1, best: 1, spicy: 0, price: 125, prep: 10, mods: MOD_PAV, img: IMG.breads, desc: 'Crisp flatbread stuffed generously with spiced grated paneer, green chilli & coriander.' },
  { slug: 'tandoori-butter-roti', name: 'Tandoori Butter Roti', category: 'Indian Breads', station: 'Tandoor', jain: 1, best: 0, spicy: 0, price: 45, prep: 5, mods: MOD_BREAD, img: IMG.breads, desc: 'Classic crisp whole-wheat flatbread baked against blazing clay walls with light butter.' },
  { slug: 'missi-roti-delhi', name: 'Desi Ghee Missi Roti', category: 'Indian Breads', station: 'Tandoor', jain: 1, best: 0, spicy: 0, price: 65, prep: 6, mods: MOD_BREAD, img: IMG.breads, desc: 'Savory chickpea-flour & whole-wheat bread flecked with ajwain, methi & roasted cumin.' },

  // 6. Biryani & Rice (4)
  { slug: 'subz-dum-handi-biryani', name: 'Subz Dum Handi Biryani', category: 'Biryani & Rice', station: 'Kitchen', jain: 1, best: 1, spicy: 1, price: 295, prep: 16, mods: [{ id: 'side_raita', name: 'Mint Cucumber Raita', price: 45 }, { id: 'extra_paneer', name: 'Extra Paneer Pieces', price: 60 }], img: IMG.biryani, desc: 'Aged basmati layered with garden veggies, saffron, caramelized onions & paneer in clay handi.' },
  { slug: 'paneer-tikka-pulao', name: 'Paneer Tikka Pulao', category: 'Biryani & Rice', station: 'Kitchen', jain: 1, best: 0, spicy: 0, price: 275, prep: 12, mods: [{ id: 'side_raita', name: 'Mint Cucumber Raita', price: 45 }], img: IMG.biryani, desc: 'Fragrant ghee rice tossed with charred paneer tikka cubes, cashews & whole garam masala.' },
  { slug: 'jeera-basmati-rice', name: 'Ghee Jeera Rice', category: 'Biryani & Rice', station: 'Kitchen', jain: 1, best: 0, spicy: 0, price: 175, prep: 8, mods: [], img: IMG.curry, desc: 'Fluffy long-grain basmati gently tempered with crackling cumin seeds & fresh coriander.' },
  { slug: 'steamed-basmati-rice', name: 'Steamed Basmati Rice', category: 'Biryani & Rice', station: 'Kitchen', jain: 1, best: 0, spicy: 0, price: 145, prep: 6, mods: [], img: IMG.curry, desc: 'Aromatic long-grain aged basmati steamed light to pair with rich curries.' },

  // 7. Royal Thalis (2)
  { slug: 'rasika-maharaja-thali', name: 'Rasika Royal Veg Thali', category: 'Royal Thalis', station: 'Kitchen', jain: 1, best: 1, spicy: 0, price: 395, prep: 15, mods: [{ id: 'sweet_upgrade', name: 'Upgrade Sweet to Rasmalai', price: 40 }], img: IMG.thali, desc: 'Dal Makhani, Paneer Butter Masala, Jeera Pulao, 2 Laccha Parathas, Raita, Papad & Gulab Jamun.' },
  { slug: 'delhi-executive-thali', name: 'Old Delhi Lunch Thali', category: 'Royal Thalis', station: 'Kitchen', jain: 1, best: 0, spicy: 0, price: 275, prep: 12, mods: [{ id: 'side_lassi', name: 'Add Sweet Lassi', price: 85 }], img: IMG.thali, desc: 'Punjabi Chole, Yellow Dal Tadka, Steamed Rice, 2 Butter Rotis, Salad & 1 Gulab Jamun.' },

  // 8. Mithai & Desserts (12 Authentic Indian Sweets!)
  { slug: 'kesar-rasmalai', name: 'Kesar Pista Rasmalai (2 pcs)', category: 'Mithai & Desserts', station: 'Chaat', jain: 1, best: 1, spicy: 0, price: 145, prep: 4, mods: MOD_SWEET, img: IMG.mithai, desc: 'Chilled saffron-infused malai patties garnished with roasted pistachios & dried rose petals.' },
  { slug: 'warm-gulab-jamun', name: 'Warm Gulab Jamun (2 pcs)', category: 'Mithai & Desserts', station: 'Chaat', jain: 1, best: 1, spicy: 0, price: 115, prep: 4, mods: [{ id: 'icecream_scoop', name: 'Add Vanilla Ice Cream Scoop', price: 45 }], img: '/images/dishes/nano-warm-gulab-jamun.jpg', desc: 'Pure khoya dumplings simmered gently in cardamom-rose sugar syrup, served warm.' },
  { slug: 'moong-dal-halwa', name: 'Desi Ghee Moong Dal Halwa', category: 'Mithai & Desserts', station: 'Kitchen', jain: 1, best: 1, spicy: 0, price: 185, prep: 6, mods: MOD_SWEET, img: '/images/dishes/nano-moong-dal-halwa.jpg', desc: 'Slow-roasted yellow lentils enriched with pure desi ghee, Kashmiri saffron & almonds.' },
  { slug: 'kaju-katli-plate', name: 'Silver-Leaf Kaju Katli (250g)', category: 'Mithai & Desserts', station: 'Chaat', jain: 1, best: 1, spicy: 0, price: 320, prep: 3, mods: MOD_SWEET, img: '/images/dishes/nano-kaju-katli-plate.jpg', desc: 'Smooth diamond-cut Goan cashew fudge delicately perfumed with rose water & edible silver.' },
  { slug: 'desi-ghee-motichoor-ladoo', name: 'Motichoor Ladoo (4 pcs)', category: 'Mithai & Desserts', station: 'Chaat', jain: 1, best: 1, spicy: 0, price: 160, prep: 3, mods: MOD_SWEET, img: '/images/dishes/nano-desi-ghee-motichoor-ladoo.jpg', desc: 'Fine golden boondi pearls fried in pure cow ghee and bound with melon seeds & cardamom.' },
  { slug: 'jalebi-kesar-rabri', name: 'Hot Desi Ghee Jalebi + Rabri', category: 'Mithai & Desserts', station: 'Chaat', jain: 1, best: 1, spicy: 0, price: 175, prep: 8, mods: MOD_SWEET, img: '/images/dishes/nano-jalebi-kesar-rabri.jpg', desc: 'Crisp spiral saffron jalebis dipped hot in syrup and served beside thick chilled malai rabri.' },
  { slug: 'kulfi-falooda-royal', name: 'Royal Matka Kulfi Falooda', category: 'Mithai & Desserts', station: 'Drinks', jain: 1, best: 0, spicy: 0, price: 165, prep: 5, mods: MOD_SWEET, img: '/images/dishes/nano-kulfi-falooda-royal.jpg', desc: 'Slow-reduced malai kulfi layered with rose syrup, silky falooda vermicelli & basil seeds.' },
  { slug: 'gajar-ka-halwa', name: 'Delhi Winter Gajar Halwa', category: 'Mithai & Desserts', station: 'Kitchen', jain: 1, best: 0, spicy: 0, price: 175, prep: 6, mods: MOD_SWEET, img: '/images/dishes/nano-gajar-ka-halwa.jpg', desc: 'Sweet red carrots simmered slowly with full-cream milk, khoya, ghee & toasted cashews.' },
  { slug: 'rajbhog-saffron', name: 'Kesar Rajbhog (2 pcs)', category: 'Mithai & Desserts', station: 'Chaat', jain: 1, best: 0, spicy: 0, price: 120, prep: 3, mods: MOD_SWEET, img: '/images/dishes/nano-rajbhog-saffron.jpg', desc: 'Large saffron-soaked Bengali chhena dumplings stuffed with dry fruits & crushed cardamom.' },
  { slug: 'besan-ladoo-ghee', name: 'Danedar Besan Ladoo (4 pcs)', category: 'Mithai & Desserts', station: 'Chaat', jain: 1, best: 0, spicy: 0, price: 150, prep: 3, mods: MOD_SWEET, img: '/images/dishes/nano-besan-ladoo-ghee.jpg', desc: 'Nutty slow-roasted chickpea flour ladoos crafted with desi ghee, bura sugar & almonds.' },
  { slug: 'malai-ghewar-slice', name: 'Rajasthani Malai Ghewar', category: 'Mithai & Desserts', station: 'Chaat', jain: 1, best: 0, spicy: 0, price: 210, prep: 4, mods: MOD_SWEET, img: IMG.mithai, desc: 'Honeycomb crisp festive disc soaked in light syrup and crowned with thick malai & pista.' },
  { slug: 'milk-cake-kalakand', name: 'Alwar Milk Cake (250g)', category: 'Mithai & Desserts', station: 'Chaat', jain: 1, best: 0, spicy: 0, price: 265, prep: 3, mods: MOD_SWEET, img: IMG.mithai, desc: 'Caramelized dense milk fudge with signature golden center & subtle cardamom warmth.' },

  // 9. Drinks & Beverages (5)
  { slug: 'kesar-mango-lassi', name: 'Thick Mango Lassi', category: 'Drinks', station: 'Drinks', jain: 1, best: 1, spicy: 0, price: 140, prep: 4, mods: MOD_DRINK, img: IMG.drinks, desc: 'Alphonso mango pulp churned with thick creamy dahi and topped with crushed pistachios.' },
  { slug: 'masala-kulhad-chai', name: 'Masala Kulhad Chai', category: 'Drinks', station: 'Drinks', jain: 1, best: 1, spicy: 0, price: 65, prep: 5, mods: MOD_DRINK, img: IMG.drinks, desc: 'Cardamom, crushed ginger & Assam tea simmered to perfection in a clay kulhad.' },
  { slug: 'fresh-lime-soda', name: 'Fresh Lime Soda', category: 'Drinks', station: 'Drinks', jain: 1, best: 0, spicy: 0, price: 95, prep: 3, mods: [{ id: 'sweet_salt', name: 'Sweet & Salted Mix', price: 0 }], img: IMG.drinks, desc: 'Crisp sparkling lemon refresher with garden mint leaves & roasted kala namak.' },
  { slug: 'punjabi-chaas', name: 'Spiced Punjabi Chaas', category: 'Drinks', station: 'Drinks', jain: 1, best: 0, spicy: 0, price: 85, prep: 3, mods: [], img: IMG.drinks, desc: 'Cooling hand-churned buttermilk tempered with roasted jeera, mint & black salt.' },
  { slug: 'delhi-cold-coffee', name: 'Classic Cold Coffee + Ice Cream', category: 'Drinks', station: 'Drinks', jain: 1, best: 1, spicy: 0, price: 155, prep: 4, mods: MOD_DRINK, img: IMG.drinks, desc: 'Frothy blended café cold coffee finished with a scoop of vanilla bean ice cream & cocoa.' },
];

const TABLES = [
  ['T01', 'Table 01', 2, 'Window'],
  ['T02', 'Table 02', 2, 'Window'],
  ['T03', 'Table 03', 4, 'Main Hall'],
  ['T04', 'Table 04', 4, 'Main Hall'],
  ['T05', 'Table 05', 4, 'Main Hall'],
  ['T06', 'Table 06', 6, 'Main Hall'],
  ['T07', 'Table 07', 4, 'Courtyard'],
  ['T08', 'Table 08', 6, 'Courtyard'],
  ['T09', 'Table 09', 4, 'Family Lounge'],
  ['T10', 'Table 10', 8, 'Private Dining'],
];

async function seedDatabase() {
  const admin = await db.get('SELECT id FROM users WHERE email = ?', [ADMIN_EMAIL.toLowerCase()]);
  if (!admin) {
    await db.run('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)', [
      'Owner (Rasika)',
      ADMIN_EMAIL.toLowerCase(),
      await hashPassword(ADMIN_PASSWORD),
      'admin',
    ]);
  }
  const chef = await db.get('SELECT id FROM users WHERE email = ?', [KITCHEN_EMAIL.toLowerCase()]);
  if (!chef) {
    await db.run('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)', [
      'Head Chef (Kitchen)',
      KITCHEN_EMAIL.toLowerCase(),
      await hashPassword(KITCHEN_PASSWORD),
      'kitchen',
    ]);
  }
  for (const [code, label, cap, sec] of TABLES) {
    await db.run(
      'INSERT INTO restaurant_tables (table_code, label, capacity, section) VALUES (?, ?, ?, ?) ON CONFLICT(table_code) DO NOTHING',
      [code, label, cap, sec]
    );
  }
  const countRow = await db.get('SELECT COUNT(*) AS cnt FROM menu_items');
  if (Number(countRow?.cnt || 0) === 0) {
    for (const m of MENU_ITEMS) {
      await db.run(
        `INSERT INTO menu_items
          (slug, name, category, station, jain_available, is_bestseller, is_spicy, price_inr, description, image_url, prep_minutes, modifiers_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(slug) DO NOTHING`,
        [m.slug, m.name, m.category, m.station, dbBool(m.jain), dbBool(m.best), dbBool(m.spicy), m.price, m.desc, m.img, m.prep, JSON.stringify(m.mods)]
      );
    }
  }

  // Automatically promote newly bundled Nano Banana photos into existing DB rows
  // (never overwrites custom owner-uploaded photos under /images/uploads/).
  for (const m of MENU_ITEMS) {
    if (m.img.startsWith('/images/dishes/nano-')) {
      await db.run(
        "UPDATE menu_items SET image_url = ?, updated_at = datetime('now') WHERE slug = ? AND image_url != ? AND image_url NOT LIKE '/images/uploads/%'",
        [m.img, m.slug, m.img]
      );
    }
  }

  // Seed default live promo coupons (idempotent)
  const coupons = [
    ['WELCOME100', 'flat', 100, 499, 100, '₹100 off on orders above ₹499'],
    ['RASIKA15', 'percent', 15, 399, 200, '15% off up to ₹200 on ₹399+'],
    ['MITHAI50', 'flat', 50, 299, 50, '₹50 off festive sweets & chaat'],
  ];
  for (const [code, type, val, minO, maxD, desc] of coupons) {
    await db.run(
      'INSERT INTO coupons (code, type, value, min_order_inr, max_discount_inr, description) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(code) DO NOTHING',
      [code, type, val, minO, maxD, desc]
    );
  }
}

module.exports = { seedDatabase, MENU_ITEMS };
