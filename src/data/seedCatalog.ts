import heroGroceryMarket from '../assets/images/hero_grocery_market_1797790038750.webp';
import singleVineTomatoes from '../assets/images/single_vine_tomatoes_1797790653060.webp';
import prodFreshApples from '../assets/images/prod_fresh_apples_1797790040380.webp';
import singleCowMilk from '../assets/images/single_cow_milk_1797790653638.webp';
import singleMalaiPaneer from '../assets/images/single_malai_paneer_1797790651373.webp';
import singleTableButter from '../assets/images/single_table_butter_1797790657190.webp';
import prodBasmatiRice from '../assets/images/prod_basmati_rice_1797790039287.webp';
import prodOliveOil from '../assets/images/prod_olive_oil_1797790039609.webp';
import singleKettleChips from '../assets/images/single_kettle_chips_1797790654139.webp';
import singleRoastedAlmonds from '../assets/images/single_roasted_almonds_1797790680220.webp';
import singleMangoJuice from '../assets/images/single_mango_juice_1797790680899.webp';
import singleLemonCooler from '../assets/images/single_lemon_cooler_1797790678899.webp';
import singleHardcoverNotebook from '../assets/images/single_hardcover_notebook_1797790679768.webp';
import singleGelPen from '../assets/images/single_gel_pen_1797790678337.webp';
import singleCottonTshirt from '../assets/images/single_cotton_tshirt_1797790682372.webp';
import type { Product } from '../types';

export const HERO_IMAGE = heroGroceryMarket;

export const FOOD_CATEGORIES = new Set(['Fresh Produce', 'Dairy', 'Pantry', 'Snacks & Drinks']);

export const SEED_PRODUCTS: Array<Omit<Product, 'id' | 'createdAt' | 'updatedAt'>> = [
  {
    sku: 'NDH-PRD-01',
    name: 'Fresh Vine Tomatoes',
    category: 'Fresh Produce',
    price: 48,
    compareAtPrice: 60,
    stock: 65,
    imageUrl: singleVineTomatoes,
    description:
      'Firm, ripe red vine tomatoes picked daily for curries, salads, and everyday pure veg cooking.',
    material: '100% fresh farm-grown red tomatoes',
    dimensions: '1 kg',
    variantLabel: '1 kg Pack',
    active: true,
    featured: true,
  },
  {
    sku: 'NDH-PRD-02',
    name: 'Crisp Red Gala Apples',
    category: 'Fresh Produce',
    price: 210,
    compareAtPrice: 245,
    stock: 64,
    imageUrl: prodFreshApples,
    description:
      'Orchard-picked sweet, crisp Gala apples graded for uniform crunch and juicy bite. Ideal for snacking and school lunchboxes.',
    material: 'Fresh whole orchard apples',
    dimensions: '1 kg (approx. 6–7 apples)',
    variantLabel: '1 kg Pack',
    active: true,
    featured: true,
  },
  {
    sku: 'NDH-DRY-01',
    name: 'Whole Cow Milk',
    category: 'Dairy',
    price: 68,
    stock: 50,
    imageUrl: singleCowMilk,
    description:
      'Fresh pasteurized full-cream cow milk chilled and bottled daily with no added preservatives.',
    material: '100% pure pasteurized cow milk',
    dimensions: '1 L glass bottle',
    variantLabel: '1 L Bottle',
    active: true,
    featured: true,
  },
  {
    sku: 'NDH-DRY-02',
    name: 'Fresh Malai Paneer',
    category: 'Dairy',
    price: 95,
    compareAtPrice: 110,
    stock: 38,
    imageUrl: singleMalaiPaneer,
    description:
      'Soft, creamy vegetarian malai paneer made from fresh whole milk. Ready to cube for gravies, bhurji, or tikka.',
    material: 'Pasteurized milk, citric acid (pure veg)',
    dimensions: '200 g block',
    variantLabel: '200 g Block',
    active: true,
    featured: true,
  },
  {
    sku: 'NDH-DRY-03',
    name: 'Unsalted Table Butter',
    category: 'Dairy',
    price: 62,
    stock: 44,
    imageUrl: singleTableButter,
    description:
      'Smooth, rich unsalted cultured butter wrapped in parchment for baking, parathas, and daily breakfast toast.',
    material: 'Pure pasteurized milk fat',
    dimensions: '100 g block',
    variantLabel: '100 g Block',
    active: true,
    featured: false,
  },
  {
    sku: 'NDH-PNT-01',
    name: 'Aged Royal Basmati Rice',
    category: 'Pantry',
    price: 395,
    compareAtPrice: 450,
    stock: 58,
    imageUrl: prodBasmatiRice,
    description:
      'Extra-long-grain Himalayan foothills basmati aged 24 months for delicate aroma and fluffy, non-sticky grains in pulao, biryani, and daily meals.',
    material: 'Single-origin aged white basmati rice',
    dimensions: '2 kg pouch',
    variantLabel: '2 kg Kraft Bag',
    active: true,
    featured: true,
  },
  {
    sku: 'NDH-PNT-02',
    name: 'Cold-Pressed Extra Virgin Olive Oil',
    category: 'Pantry',
    price: 649,
    stock: 28,
    imageUrl: prodOliveOil,
    description:
      'First cold-pressed olive oil bottled in UV-protective dark glass to preserve freshness for salads, roasting, and everyday cooking.',
    material: '100% pure extra virgin olive oil',
    dimensions: '500 ml glass bottle',
    variantLabel: '500 ml Bottle',
    active: true,
    featured: true,
  },
  {
    sku: 'NDH-SNK-01',
    name: 'Salted Kettle Potato Chips',
    category: 'Snacks & Drinks',
    price: 55,
    compareAtPrice: 65,
    stock: 80,
    imageUrl: singleKettleChips,
    description:
      'Thick-cut golden kettle-cooked potato chips lightly tossed with sea salt. 100% pure vegetarian crunchy snack.',
    material: 'Potatoes, sunflower oil, sea salt',
    dimensions: '150 g pack',
    variantLabel: '150 g Pack',
    active: true,
    featured: true,
  },
  {
    sku: 'NDH-SNK-02',
    name: 'Roasted Salted Almonds',
    category: 'Snacks & Drinks',
    price: 125,
    compareAtPrice: 145,
    stock: 52,
    imageUrl: singleRoastedAlmonds,
    description:
      'Whole California almonds dry-roasted to a light crunch with a pinch of rock salt for healthy everyday snacking.',
    material: 'Whole almonds, rock salt',
    dimensions: '100 g pouch',
    variantLabel: '100 g Pouch',
    active: true,
    featured: false,
  },
  {
    sku: 'NDH-DRK-01',
    name: 'Alphonso Mango Juice',
    category: 'Snacks & Drinks',
    price: 60,
    stock: 74,
    imageUrl: singleMangoJuice,
    description:
      'Thick, naturally sweet Alphonso mango juice bottled chilled in glass with real fruit pulp.',
    material: 'Alphonso mango pulp, water, cane sugar',
    dimensions: '300 ml glass bottle',
    variantLabel: '300 ml Bottle',
    active: true,
    featured: true,
  },
  {
    sku: 'NDH-DRK-02',
    name: 'Sparkling Lemon-Mint Cooler',
    category: 'Snacks & Drinks',
    price: 55,
    stock: 68,
    imageUrl: singleLemonCooler,
    description:
      'Crisp carbonated refreshment infused with real lemon juice and cooling garden mint extract.',
    material: 'Sparkling water, lemon juice, mint extract',
    dimensions: '300 ml glass bottle',
    variantLabel: '300 ml Bottle',
    active: true,
    featured: false,
  },
  {
    sku: 'NDH-STN-01',
    name: 'A5 Ruled Hardcover Notebook',
    category: 'Stationery',
    price: 149,
    compareAtPrice: 175,
    stock: 46,
    imageUrl: singleHardcoverNotebook,
    description:
      'Matte sage hardcover notebook with 160 smooth ruled pages and a sewn bookmark ribbon for school, college, or office notes.',
    material: '100 GSM acid-free paper, matte hardcover',
    dimensions: 'A5 · 160 pages',
    variantLabel: 'Single Notebook',
    active: true,
    featured: true,
  },
  {
    sku: 'NDH-STN-02',
    name: 'Matte Black Gel Pen',
    category: 'Stationery',
    price: 25,
    stock: 120,
    imageUrl: singleGelPen,
    description:
      'Fast-drying smooth black gel rollerball pen with a comfortable matte barrel and fine 0.5 mm precision tip.',
    material: 'Matte ABS barrel, black gel ink',
    dimensions: '0.5 mm tip · 1 pen',
    variantLabel: 'Single Pen',
    active: true,
    featured: false,
  },
  {
    sku: 'NDH-CLT-01',
    name: '100% Cotton Crew T-Shirt',
    category: 'Clothing',
    price: 399,
    compareAtPrice: 499,
    stock: 38,
    imageUrl: singleCottonTshirt,
    description:
      'Breathable combed cotton regular-fit crew-neck t-shirt in soft sage green. Pre-shrunk jersey knit for daily comfort.',
    material: '100% combed breathable cotton (180 GSM)',
    dimensions: 'Size M (also in S / L / XL)',
    variantLabel: 'Sage Green · Single Tee',
    active: true,
    featured: true,
  },
];
