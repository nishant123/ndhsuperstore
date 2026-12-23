import pkgMilkCarton from '../assets/images/pkg_milk_carton_1797792400804.webp';
import pkgPaneerPack from '../assets/images/pkg_paneer_pack_1797792403459.webp';
import pkgButterBox from '../assets/images/pkg_butter_box_1797792401258.webp';
import pkgCurdTub from '../assets/images/pkg_curd_tub_1797792401248.webp';
import type { Product, ProductCategory } from '../types';

export const FEATURED_BRANDS: string[] = [
  'Amul',
  'Mother Dairy',
  'Milky Mist',
  'Nandini',
  'India Gate',
  'Daawat',
  'Aashirvaad',
  'Tata Sampann',
  'Fortune',
  'Everest',
  'MDH',
  "Haldiram's",
  'Bikaji',
  "Lay's",
  'Bingo!',
  'Maggi',
  'Britannia',
  'Parle',
  'Paper Boat',
  'Real',
  'Classmate',
  'DOMS',
  'Apsara',
  'Jockey',
  'Dove',
  'Colgate',
  'Himalaya',
  'Dettol',
  'Nivea',
  'Surf Excel',
  'Tide',
  'Vim',
  'Lizol',
  'Harpic',
  'Scotch-Brite',
  'Duracell',
  'Philips',
  'Gala',
  'Milton',
];

function pickBrand(category: ProductCategory, name: string, idx: number): string {
  const n = name.toLowerCase();

  if (category === 'Fresh Produce') {
    const produceBrands = ['Fresho', 'Farm Fresh', 'Organic Tattva', 'NDH Fresh', 'Kisan Direct'];
    if (/organic|avocado|blueberr|strawberr|broccoli|basil|rosemary|parsley|celery|zucchini/.test(n)) {
      return idx % 2 === 0 ? 'Organic Tattva' : 'Fresho';
    }
    return produceBrands[idx % produceBrands.length];
  }

  if (category === 'Dairy') {
    if (/soymilk|soy milk/.test(n)) return 'Sofit';
    if (/almond milk/.test(n)) return 'Almond Breeze';
    if (/oat milk|oat yogurt/.test(n)) return 'Oatish';
    if (/coconut milk/.test(n)) return 'Dabur';
    if (/vegan cheddar/.test(n)) return 'Urban Platter';
    if (/tofu/.test(n)) return 'Murginns';
    if (/probiotic curd drink/.test(n)) return 'Yakult';
    if (/kefir/.test(n)) return 'Epigamia';
    if (/greek yogurt|flavored yogurt/.test(n)) return idx % 2 === 0 ? 'Epigamia' : 'Milky Mist';
    if (/cheese spread|cheese slice|cheese cube/.test(n)) return idx % 2 === 0 ? 'Britannia' : 'Amul';
    if (/mozzarella|cheddar|gouda|parmesan|ricotta|mascarpone|feta|brie|camembert|provolone/.test(n)) {
      return idx % 3 === 0 ? 'Amul' : idx % 3 === 1 ? 'Milky Mist' : 'Gowardhan';
    }
    if (/condensed milk|evaporated milk|milk powder|dairy whitener/.test(n)) {
      return idx % 2 === 0 ? 'Nestlé' : 'Amul';
    }
    if (/mishti doi/.test(n)) return 'Mother Dairy';
    if (/shrikhand|amrakhand/.test(n)) return idx % 2 === 0 ? 'Amul' : 'Gowardhan';
    if (/kulfi|rabri/.test(n)) return idx % 2 === 0 ? "Kwality Wall's" : 'Amul';
    if (/a2|bilona/.test(n)) return idx % 2 === 0 ? 'Mother Dairy' : 'Gowardhan';
    if (/paneer/.test(n)) return ['Amul', 'Mother Dairy', 'Milky Mist', 'Verka'][idx % 4];
    if (/butter|ghee/.test(n)) return ['Amul', 'Mother Dairy', 'Gowardhan', 'Nandini', 'Verka'][idx % 5];
    if (/lassi|buttermilk|chaas|dahi|curd|sour cream/.test(n)) {
      return ['Amul', 'Mother Dairy', 'Milky Mist', 'Nandini', 'Verka'][idx % 5];
    }
    if (/milkshake|flavored milk|badam|rose|chocolate|cardamom|cold coffee/.test(n)) {
      return ['Amul', 'Epigamia', 'Mother Dairy', 'Cavins'][idx % 4];
    }
    return ['Amul', 'Mother Dairy', 'Nandini', 'Verka', 'Milky Mist'][idx % 5];
  }

  if (category === 'Pantry') {
    if (/basmati/.test(n)) return ['India Gate', 'Daawat', 'Kohinoor'][idx % 3];
    if (/rice|poha|sabudana|quinoa/.test(n)) return ['India Gate', 'Daawat', 'Tata Sampann', '24 Mantra Organic'][idx % 4];
    if (/atta|flour|maida|besan|sattu|sooji|dalia|oats/.test(n)) {
      return ['Aashirvaad', 'Pillsbury', 'Fortune', 'Saffola', 'Organic Tattva'][idx % 5];
    }
    if (/dal|moong|masoor|urad|chana|rajma|lobia|peas|vatana|soyabean/.test(n)) {
      return ['Tata Sampann', '24 Mantra Organic', 'Fortune', 'Patanjali'][idx % 4];
    }
    if (/olive oil|avocado.*oil/.test(n)) return idx % 2 === 0 ? 'Borges' : 'Figaro';
    if (/mustard|sunflower|groundnut|rice bran|sesame|coconut oil|soyabean oil/.test(n)) {
      return ['Fortune', 'Saffola', 'Dhara', 'Gemini', 'Patanjali'][idx % 5];
    }
    if (/salt/.test(n)) return idx % 2 === 0 ? 'Tata Salt' : 'Catch';
    if (/sugar|jaggery|gur/.test(n)) return idx % 2 === 0 ? 'Madhur' : '24 Mantra Organic';
    if (/green tea|darjeeling/.test(n)) return idx % 2 === 0 ? 'Organic India' : 'Taj Mahal';
    if (/assam|tea/.test(n)) return ['Tata Tea', 'Red Label', 'Taj Mahal', 'Wagh Bakri'][idx % 4];
    if (/coffee/.test(n)) return idx % 2 === 0 ? 'Nescafé' : 'Bru';
    if (/honey/.test(n)) return idx % 2 === 0 ? 'Dabur' : 'Patanjali';
    if (/pasta/.test(n)) return idx % 2 === 0 ? 'Barilla' : 'Del Monte';
    if (/ketchup|jam/.test(n)) return 'Kissan';
    if (/sambar/.test(n)) return idx % 2 === 0 ? 'MTR' : 'Aachi';
    return ['Everest', 'MDH', 'Catch', 'Badshah', 'Tata Sampann'][idx % 5];
  }

  if (category === 'Snacks & Drinks') {
    if (/potato chips|magic masala|cream & onion/.test(n)) return ["Lay's", 'Bingo!', 'Balaji'][idx % 3];
    if (/tortilla|nacho/.test(n)) return idx % 2 === 0 ? 'Cornitos' : 'Doritos';
    if (/banana chips|tapioca|sweet potato/.test(n)) return idx % 2 === 0 ? 'Too Yumm!' : 'Balaji';
    if (/bhujia|mixture|moong dal|chana dal|murukku|chakli|mathri|khakhra|peanut/.test(n)) {
      return ["Haldiram's", 'Bikaji', 'Bikano', 'Balaji'][idx % 4];
    }
    if (/makhana/.test(n)) return idx % 2 === 0 ? 'Farmley' : 'Too Yumm!';
    if (/popcorn/.test(n)) return 'Act II';
    if (/almond|cashew|pistachio|walnut|raisin|date|fig|cranberr|apricot|seed|chia|flax/.test(n)) {
      return ['Happilo', 'Farmley', 'Nutraj'][idx % 3];
    }
    if (/cookie|biscuit|rusk|wafer/.test(n)) {
      return ['Britannia', 'Parle', 'Sunfeast', "McVitie's", 'Oreo'][idx % 5];
    }
    if (/belgian dark/.test(n)) return 'Lindt';
    if (/chocolate|praline/.test(n)) return idx % 2 === 0 ? 'Cadbury' : 'Nestlé';
    if (/chikki/.test(n)) return "Haldiram's";
    if (/bar/.test(n)) return 'Yoga Bar';
    if (/pretzel|breadstick|rice cake/.test(n)) return 'Too Yumm!';
    if (/noodle/.test(n)) return 'Maggi';
    if (/mango juice|aam panna|shikanji|jeera soda|thandai/.test(n)) {
      return ['Paper Boat', 'Maaza', 'Real', 'Frooti'][idx % 4];
    }
    if (/juice|nectar|lychee/.test(n)) return ['Real', 'Tropicana', 'Paper Boat'][idx % 3];
    if (/coconut water/.test(n)) return 'Paper Boat';
    if (/iced tea/.test(n)) return 'Lipton';
    if (/rose sharbat|khus/.test(n)) return 'Hamdard Rooh Afza';
    if (/mineral water|alkaline/.test(n)) return idx % 2 === 0 ? 'Bisleri' : 'Kinley';
    if (/tonic|ginger ale|club soda/.test(n)) return 'Schweppes';
    if (/cola/.test(n)) return idx % 2 === 0 ? 'Coca-Cola' : 'Thums Up';
    if (/orange fizz/.test(n)) return 'Fanta';
    if (/lime soda|cooler|electrolyte|berry fizz/.test(n)) return ['Limca', 'Sprite', 'Paper Boat'][idx % 3];
    return ["Haldiram's", 'Britannia', 'Parle'][idx % 3];
  }

  if (category === 'Stationery') {
    if (/notebook|journal|register|drawing book|sketchbook|planner|calendar|bill book|ledger|copier paper|chart paper/.test(n)) {
      return ['Classmate', 'Navneet', 'Camlin', 'Brustro'][idx % 4];
    }
    if (/gel pen|ballpoint|click ball|rollerball/.test(n)) {
      return ['Reynolds', 'Cello', 'Pilot', 'Uni-ball'][idx % 4];
    }
    if (/fountain pen|calligraphy/.test(n)) return 'Parker';
    if (/fineliner|highlighter|marker/.test(n)) return ['Faber-Castell', 'Camlin', 'Staedtler', 'DOMS'][idx % 4];
    if (/pencil|eraser|sharpener|ruler|scale|protractor|compass|divider/.test(n)) {
      return ['Apsara', 'Nataraj', 'Camlin', 'Faber-Castell'][idx % 4];
    }
    if (/glue/.test(n)) return /stick/.test(n) ? 'Fevistick' : 'Fevicol';
    if (/tape/.test(n)) return 'Scotch';
    if (/stapler|punch|scissors|cutter|clip/.test(n)) return 'Kangaro';
    if (/sticky|page flag/.test(n)) return '3M Post-it';
    if (/folder|file|envelope|clipboard|pouch|holder/.test(n)) return ['Solo', 'Oddy'][idx % 2];
    if (/calculator/.test(n)) return 'Casio';
    if (/brush|paint|ink/.test(n)) return ['Camlin', 'Brustro'][idx % 2];
    return ['Classmate', 'Camlin', 'Apsara'][idx % 3];
  }

  if (category === 'Clothing') {
    if (/kurta|kurti|dupatta|salwar|palazzo/.test(n)) return ['Fabindia', 'Biba', 'W'][idx % 3];
    if (/jeans|denim/.test(n)) return "Levi's";
    if (/oxford|linen|mandarin|flannel|half-sleeve/.test(n)) {
      return ['Allen Solly', 'Van Heusen', 'Peter England', 'Louis Philippe'][idx % 4];
    }
    if (/polo/.test(n)) return 'U.S. Polo Assn.';
    if (/sweatshirt|hoodie|cardigan|jacket|beanie/.test(n)) return ['Monte Carlo', 'Max', 'Puma'][idx % 3];
    if (/vest|camisole|thermal|socks|pyjama|shorts|legging/.test(n)) return 'Jockey';
    if (/joggers|cap/.test(n)) return ['Puma', 'Adidas', 'Nike'][idx % 3];
    if (/kids|baby/.test(n)) return 'Max';
    return ['Jockey', 'Max', 'Allen Solly', 'Van Heusen'][idx % 4];
  }

  if (category === 'Personal Care') {
    if (/sandal.*soap|haldi chandan/.test(n)) return 'Mysore Sandal';
    if (/neem|tulsi|baby|face wash|multani|aloe vera/.test(n) && !/hand wash/.test(n)) {
      return /baby/.test(n) ? "Johnson's Baby" : ['Himalaya', 'Biotique', 'Mamaearth'][idx % 3];
    }
    if (/soap/.test(n)) return ['Dove', 'Pears', 'Dettol', 'Lux', 'Santoor', 'Medimix', 'Cinthol'][idx % 7];
    if (/shampoo|conditioner|hair mask/.test(n)) {
      return ['Dove', 'Pantene', 'Head & Shoulders', 'Sunsilk', "L'Oréal Paris", 'Mamaearth'][idx % 6];
    }
    if (/hair oil|serum/.test(n)) return ['Parachute', 'Dabur', 'Bajaj', 'Indulekha'][idx % 4];
    if (/toothpaste/.test(n)) return /sensitive/.test(n) ? 'Sensodyne' : ['Colgate', 'Pepsodent', 'Dabur', 'Patanjali'][idx % 4];
    if (/toothbrush|tongue|floss/.test(n)) return /bamboo/.test(n) ? 'Colgate' : 'Oral-B';
    if (/mouthwash/.test(n)) return 'Listerine';
    if (/vitamin c|toner|sunscreen|micellar/.test(n)) return ['Minimalist', 'Plum', 'Garnier', 'Neutrogena'][idx % 4];
    if (/lotion|moisturizer|hand cream/.test(n)) return ['Nivea', 'Vaseline', 'Cetaphil', 'Ponds'][idx % 4];
    if (/lip balm|petroleum/.test(n)) return 'Vaseline';
    if (/shower gel|body wash/.test(n)) return ['Dove', 'Nivea', 'Pears'][idx % 3];
    if (/hand wash|sanitizer|antiseptic/.test(n)) return ['Dettol', 'Lifebuoy'][idx % 2];
    if (/tissue|ear buds|cotton/.test(n)) return 'Origami';
    if (/deodorant/.test(n)) return idx % 2 === 0 ? 'Fogg' : 'Nivea';
    if (/shaving|aftershave/.test(n)) return 'Gillette';
    if (/talcum/.test(n)) return 'Yardley';
    return ['Dove', 'Himalaya', 'Nivea'][idx % 3];
  }

  // Daily Uses
  if (/broom|mop|dustpan|wiper/.test(n)) return idx % 2 === 0 ? 'Gala' : 'Spotzero';
  if (/bucket|mug|dustbin|container|lunch box/.test(n)) return idx % 2 === 0 ? 'Cello' : 'Milton';
  if (/water bottle|flask|tiffin/.test(n)) return idx % 2 === 0 ? 'Milton' : 'Cello';
  if (/glass storage|baking|ice cube/.test(n)) return 'Borosil';
  if (/dishwash|scrubber|sponge|cleaning cloth|duster/.test(n)) return idx % 3 === 0 ? 'Vim' : idx % 3 === 1 ? 'Pril' : 'Scotch-Brite';
  if (/detergent|stain/.test(n)) return ['Surf Excel', 'Ariel', 'Tide', 'Rin', 'Vanish'][idx % 5];
  if (/fabric softener/.test(n)) return 'Comfort';
  if (/floor cleaner|phenyl/.test(n)) return idx % 2 === 0 ? 'Lizol' : 'Domex';
  if (/glass & mirror|degreaser/.test(n)) return 'Colin';
  if (/toilet|tile cleaner/.test(n)) return 'Harpic';
  if (/air freshener|moth|rim freshener/.test(n)) return idx % 2 === 0 ? 'Odonil' : 'Air Wick';
  if (/garbage bag|foil|cling wrap|parchment|zip-lock/.test(n)) return 'Origami';
  if (/paper towel|toilet roll|napkin/.test(n)) return 'Origami';
  if (/plate|bowl|tumbler|spoon|fork|knife|peeler|tongs|strainer|lighter/.test(n)) {
    return ['Prestige', 'Pigeon', 'Hawkins'][idx % 3];
  }
  if (/incense|agarbatti|dhoop|camphor/.test(n)) return idx % 2 === 0 ? 'Cycle Pure' : 'Mangaldeep';
  if (/battery/.test(n)) return idx % 2 === 0 ? 'Duracell' : 'Eveready';
  if (/led bulb|torch/.test(n)) return idx % 2 === 0 ? 'Philips' : 'Syska';
  if (/extension|adapter|cable|tape/.test(n)) return idx % 2 === 0 ? 'Anchor' : 'Wipro';
  if (/super glue/.test(n)) return 'Fevikwik';
  if (/padlock|latch/.test(n)) return 'Godrej';
  if (/shoe/.test(n)) return idx % 2 === 0 ? 'Kiwi' : 'Cherry Blossom';
  if (/towel|bath mat/.test(n)) return 'Spaces';
  return ['Gala', 'Scotch-Brite', 'Milton', 'Cello'][idx % 4];
}

function getDairyPackaging(name: string, basePack: string): { packLabel: string; pkgImg: string } {
  const n = name.toLowerCase();
  const sizeOnly =
    basePack
      .replace(/\s*(?:tetra\s+pack|glass\s+bottle|block|pack|pouch|carton|tub|cup|jar|tin|bottle|box|can)\b/gi, '')
      .trim() || basePack;

  if (/paneer|tofu|khoya|mawa/.test(n)) {
    return { packLabel: `${sizeOnly} · Vacuum Pack`, pkgImg: pkgPaneerPack };
  }
  if (/cheese/.test(n) && !/spread/.test(n)) {
    return { packLabel: `${sizeOnly} · Sealed Pack`, pkgImg: pkgPaneerPack };
  }
  if (/butter/.test(n)) {
    return { packLabel: `${sizeOnly} · Foil Carton`, pkgImg: pkgButterBox };
  }
  if (/ghee/.test(n)) {
    return { packLabel: `${sizeOnly} · Sealed Jar`, pkgImg: pkgButterBox };
  }
  if (/dahi|curd|yogurt|mishti doi|shrikhand|amrakhand|cream|rabri|kulfi|lassi|spread/.test(n)) {
    return { packLabel: `${sizeOnly} · Sealed Tub`, pkgImg: pkgCurdTub };
  }
  if (/milk powder|whitener|condensed|evaporated/.test(n)) {
    return { packLabel: `${sizeOnly} · Sealed Tin`, pkgImg: pkgMilkCarton };
  }
  return { packLabel: `${sizeOnly} · Sealed Carton`, pkgImg: pkgMilkCarton };
}

export function applyBrandAndPackaging(product: Product, idxInCategory: number): Product {
  const brand = pickBrand(product.category, product.name, idxInCategory);
  const brandedName = product.name.toLowerCase().startsWith(brand.toLowerCase())
    ? product.name
    : `${brand} ${product.name}`;

  if (product.category === 'Dairy') {
    const { packLabel, pkgImg } = getDairyPackaging(product.name, product.variantLabel);
    const hasExactBrandPack = /openfoodfacts\.org/i.test(product.imageUrl);
    return {
      ...product,
      brand,
      name: brandedName,
      variantLabel: packLabel,
      dimensions: packLabel,
      imageUrl: hasExactBrandPack ? product.imageUrl : pkgImg,
      description: `${brand} hygienic factory-sealed pure vegetarian dairy product (${packLabel}).`,
      material: `${brand} · Sealed retail dairy packaging`,
    };
  }

  return {
    ...product,
    brand,
    name: brandedName,
    description: `${brand} — ${product.description}`,
  };
}
