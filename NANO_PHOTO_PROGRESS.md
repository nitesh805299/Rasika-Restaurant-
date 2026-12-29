# Nano Banana 60-Dish Studio Photo Progress — Rasika

> **Goal:** Every single one of the **60 Pure-Veg dishes** gets its own bespoke, warm parchment/stoneware/brass editorial studio photo generated with **Nano Banana (`image-generator`)** — visually inspected for 100% pure-veg accuracy before copying into `public/images/dishes/nano-<slug>.jpg` and updating `menu_items.image_url` in SQLite.
>
> **Batching Note:** Run gentle batches of **2–3 images** per turn/subagent when `gemini-nano-banana-3` has capacity to avoid HTTP 503 (`UNAVAILABLE`) bursts.

**Summary (Updated 2026-12-30):**
- **Done (New Bespoke Nano Banana):** `16 / 60`
- **Done (Existing Pure-Veg Nano Hero Originals, 1 per dish):** `9 / 60`
- **Total Pure-Veg Nano Locked In:** `25 / 60`
- **Pending Nano Banana:** `35 / 60`

---

## Locked In — 25 Dishes

### New Bespoke Dish Photos (16)
| ID | Slug | Dish Name | Category | File |
|---|---|---|---|---|
| 1 | `old-delhi-golgappe` | Old Delhi Golgappe (6 pcs) | Delhi Chaat | `/images/dishes/nano-old-delhi-golgappe.jpg` |
| 2 | `raj-kachori-royal` | Raj Kachori | Delhi Chaat | `/images/dishes/nano-raj-kachori-royal.jpg` |
| 3 | `aloo-tikki-chole-chaat` | Chandni Chowk Aloo Tikki | Delhi Chaat | `/images/dishes/nano-aloo-tikki-chole-chaat.jpg` |
| 4 | `dahi-bhalla-papdi` | Dahi Bhalla Papdi Chaat | Delhi Chaat | `/images/dishes/nano-dahi-bhalla-papdi.jpg` |
| 5 | `samosa-ragda-chaat` | Samosa Chaat | Delhi Chaat | `/images/dishes/nano-samosa-ragda-chaat.jpg` |
| 6 | `palak-patta-chaat` | Crispy Palak Patta Chaat | Delhi Chaat | `/images/dishes/nano-palak-patta-chaat.jpg` |
| 7 | `matar-kulcha-delhi` | Delhi Matar Kulcha | Delhi Chaat | `/images/dishes/nano-matar-kulcha-delhi.jpg` |
| 45 | `warm-gulab-jamun` | Warm Gulab Jamun (2 pcs) | Mithai & Desserts | `/images/dishes/nano-warm-gulab-jamun.jpg` |
| 46 | `moong-dal-halwa` | Desi Ghee Moong Dal Halwa | Mithai & Desserts | `/images/dishes/nano-moong-dal-halwa.jpg` |
| 47 | `kaju-katli-plate` | Silver-Leaf Kaju Katli (250g) | Mithai & Desserts | `/images/dishes/nano-kaju-katli-plate.jpg` |
| 48 | `desi-ghee-motichoor-ladoo` | Motichoor Ladoo (4 pcs) | Mithai & Desserts | `/images/dishes/nano-desi-ghee-motichoor-ladoo.jpg` |
| 49 | `jalebi-kesar-rabri` | Hot Desi Ghee Jalebi + Rabri | Mithai & Desserts | `/images/dishes/nano-jalebi-kesar-rabri.jpg` |
| 50 | `kulfi-falooda-royal` | Royal Matka Kulfi Falooda | Mithai & Desserts | `/images/dishes/nano-kulfi-falooda-royal.jpg` |
| 51 | `gajar-ka-halwa` | Delhi Winter Gajar Halwa | Mithai & Desserts | `/images/dishes/nano-gajar-ka-halwa.jpg` |
| 52 | `rajbhog-saffron` | Kesar Rajbhog (2 pcs) | Mithai & Desserts | `/images/dishes/nano-rajbhog-saffron.jpg` |
| 53 | `besan-ladoo-ghee` | Danedar Besan Ladoo (4 pcs) | Mithai & Desserts | `/images/dishes/nano-besan-ladoo-ghee.jpg` |

### Existing Pure-Veg Nano Originals Assigned to 1 Hero Dish Each (9)
| ID | Slug | Dish Name | Category | File |
|---|---|---|---|---|
| 8 | `mumbai-butter-pav-bhaji` | Butter Pav Bhaji | Fast Food | `/images/cat-chaat.jpg` |
| 9 | `old-delhi-chole-bhature` | Old Delhi Chole Bhature | Fast Food | `/images/veg-chole.jpg` |
| 10 | `crispy-aloo-tikki-burger` | Crispy Aloo Tikki Cheese Burger | Fast Food | `/images/veg-fastfood.jpg` |
| 18 | `tandoori-paneer-tikka` | Tandoori Paneer Tikka | Tandoor Starters | `/images/veg-tandoor.jpg` |
| 24 | `rasika-dal-makhani` | Dal Makhani (18-Hr Slow Cooked) | Main Course | `/images/hero-feast.jpg` |
| 32 | `garlic-butter-naan` | Garlic Butter Naan | Indian Breads | `/images/cat-breads.jpg` |
| 42 | `rasika-maharaja-thali` | Rasika Royal Veg Thali | Royal Thalis | `/images/cat-thali.jpg` |
| 44 | `kesar-rasmalai` | Kesar Pista Rasmalai (2 pcs) | Mithai & Desserts | `/images/cat-mithai.jpg` |
| 57 | `masala-kulhad-chai` | Masala Kulhad Chai | Drinks | `/images/cat-drinks.jpg` |

---

## Pending Nano Banana — 35 Dishes (Next Priority Queue)

### Batch Queue 1 — Final 2 Mithai & Desserts
- [ ] `54` `malai-ghewar-slice` — Rajasthani Malai Ghewar *(hit 503 on 2026-12-30)*
- [ ] `55` `milk-cake-kalakand` — Alwar Milk Cake (250g) *(hit 503 on 2026-12-30)*

### Batch Queue 3 — Fast Food & Quick Bites (7)
- [ ] `11` `honey-chilli-potato` — Crispy Honey Chilli Potato
- [ ] `12` `peri-peri-masala-fries` — Peri-Peri Masala Fries
- [ ] `13` `veg-hakka-noodles` — Wok Veg Hakka Noodles
- [ ] `14` `paneer-tikka-kathi-roll` — Paneer Tikka Kathi Roll
- [ ] `15` `veg-manchurian-dry` — Crispy Veg Manchurian (Dry)
- [ ] `16` `veg-spring-rolls` — Golden Veg Spring Rolls (6 pcs)
- [ ] `17` `tandoori-paneer-flatbread` — Tandoori Paneer Kulcha Pizza

### Batch Queue 4 — Tandoor Starters (5)
- [ ] `19` `hara-bhara-kebab` — Hara Bhara Kebab (6 pcs)
- [ ] `20` `malai-paneer-tikka` — Malai Paneer Tikka
- [ ] `21` `dahi-ke-sholey` — Dahi Ke Sholey (Delhi Classic)
- [ ] `22` `stuffed-tandoori-mushroom` — Stuffed Tandoori Mushroom
- [ ] `23` `dahi-kebab-awadhi` — Awadhi Dahi Kebab

### Batch Queue 5 — Main Course & Curries (7)
- [ ] `25` `paneer-butter-masala` — Paneer Butter Masala
- [ ] `26` `kadai-paneer` — Kadai Paneer
- [ ] `27` `malai-kofta` — Shahi Malai Kofta
- [ ] `28` `dal-tadka-ghee` — Yellow Dal Tadka
- [ ] `29` `palak-paneer-lahsooni` — Palak Paneer
- [ ] `30` `amritsari-chana-masala` — Amritsari Chana Masala
- [ ] `31` `subz-diwani-handi` — Subz Diwani Handi

### Batch Queue 6 — Indian Breads (5)
- [ ] `33` `butter-naan` — Butter Naan
- [ ] `34` `laccha-paratha` — Flaky Laccha Paratha
- [ ] `35` `amritsari-paneer-kulcha` — Amritsari Paneer Kulcha
- [ ] `36` `tandoori-butter-roti` — Tandoori Butter Roti
- [ ] `37` `missi-roti-delhi` — Desi Ghee Missi Roti

### Batch Queue 7 — Biryani, Rice & Thali (5)
- [ ] `38` `subz-dum-handi-biryani` — Subz Dum Handi Biryani *(re-gen for unmistakably pure-veg chunks)*
- [ ] `39` `paneer-tikka-pulao` — Paneer Tikka Pulao
- [ ] `40` `jeera-basmati-rice` — Ghee Jeera Rice
- [ ] `41` `steamed-basmati-rice` — Steamed Basmati Rice
- [ ] `43` `delhi-executive-thali` — Old Delhi Lunch Thali

### Batch Queue 8 — Drinks (4)
- [ ] `56` `kesar-mango-lassi` — Thick Mango Lassi
- [ ] `58` `fresh-lime-soda` — Fresh Lime Soda
- [ ] `59` `punjabi-chaas` — Spiced Punjabi Chaas
- [ ] `60` `delhi-cold-coffee` — Classic Cold Coffee + Ice Cream
