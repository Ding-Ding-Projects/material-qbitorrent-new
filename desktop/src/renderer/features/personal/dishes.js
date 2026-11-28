// Forty dim sum dishes: text only, no images, no network.
export const DISHES = [
  { en: 'Har gow', yue: '蝦餃', desc: 'Translucent steamed dumplings filled with plump shrimp.' },
  { en: 'Siu mai', yue: '燒賣', desc: 'Open-topped pork and shrimp dumplings with a bright orange crown.' },
  { en: 'Char siu bao', yue: '叉燒包', desc: 'Fluffy steamed buns stuffed with sweet barbecued pork.' },
  { en: 'Cheung fun', yue: '腸粉', desc: 'Silky rice noodle rolls with shrimp, beef or char siu, finished with soy sauce.' },
  { en: 'Fung zao', yue: '鳳爪', desc: 'Braised chicken feet in a savoury black bean sauce.' },
  { en: 'Lo mai gai', yue: '糯米雞', desc: 'Sticky rice with chicken and mushroom, steamed in a lotus leaf.' },
  { en: 'Turnip cake', yue: '蘿蔔糕', desc: 'Pan-fried radish cake with bits of sausage and dried shrimp.' },
  { en: 'Egg tart', yue: '蛋撻', desc: 'A flaky pastry shell holding a wobbly, golden custard.' },
  { en: 'Pai gwat', yue: '排骨', desc: 'Steamed pork ribs with garlic and fermented black beans.' },
  { en: 'Wu gok', yue: '芋角', desc: 'Crispy taro dumplings with a lacy shell and a savoury filling.' },
  { en: 'Spring rolls', yue: '春卷', desc: 'Crisp golden rolls of shredded vegetables and pork.' },
  { en: 'Mango pudding', yue: '芒果布甸', desc: 'A cool, creamy pudding made with ripe mango.' },
  { en: 'Sesame balls', yue: '煎堆', desc: 'Chewy rice balls rolled in sesame seeds, hollow and sweet inside.' },
  { en: 'Taro dumplings', yue: '芋頭餃', desc: 'Soft, earthy taro wrapped around a warm filling.' },
  { en: 'Beef balls', yue: '牛肉丸', desc: 'Bouncy steamed beef balls with a hint of dried tangerine peel.' },
  { en: 'Steamed spare ribs with pumpkin', yue: '南瓜蒸排骨', desc: 'Tender ribs steamed over sweet slices of pumpkin.' },
  { en: 'Chiu chow fun gor', yue: '潮州粉果', desc: 'Chewy dumplings with peanuts, pork and chives.' },
  { en: 'Xiao long bao', yue: '小籠包', desc: 'Delicate soup dumplings, so pierce gently and sip the broth.' },
  { en: 'Lotus leaf rice', yue: '荷葉飯', desc: 'Fragrant rice steamed in a lotus leaf with meat and mushrooms.' },
  { en: 'Shrimp toast', yue: '蝦多士', desc: 'Crisp bread topped with a savoury shrimp paste.' },
  { en: 'Fried shrimp balls', yue: '炸蝦球', desc: 'Golden bites with a bouncy shrimp centre.' },
  { en: 'Steamed fish balls', yue: '蒸魚蛋', desc: 'Light, springy fish balls with a splash of soy.' },
  { en: 'Salted egg yolk bun', yue: '流沙包', desc: 'A soft bun that hides a molten salted egg custard.' },
  { en: 'Custard bun', yue: '奶皇包', desc: 'A sweet steamed bun with warm egg custard inside.' },
  { en: 'Red bean pancake', yue: '紅豆煎餅', desc: 'A crisp pan-fried pancake with sweet red bean paste.' },
  { en: 'Deep-fried tofu skin rolls', yue: '炸腐皮卷', desc: 'Crunchy beancurd rolls stuffed with pork and shrimp.' },
  { en: 'Steamed chicken and mushroom bun', yue: '雞包仔', desc: 'A small, savoury bun with a juicy chicken filling.' },
  { en: 'Pork and century egg congee', yue: '皮蛋瘦肉粥', desc: 'Smooth rice porridge with pork and silky century egg.' },
  { en: 'Fish ball congee', yue: '魚蛋粥', desc: 'A warm bowl of congee with soft fish balls.' },
  { en: 'Fried rice noodle rolls', yue: '炸兩', desc: 'Crisp fried dough wrapped in a soft rice noodle roll.' },
  { en: 'Dan dan noodles', yue: '擔擔麵', desc: 'Noodles in a nutty, spicy sauce with minced pork.' },
  { en: 'Mini pineapple bun', yue: '迷你菠蘿包', desc: 'A sweet bun with a crackly, golden top.' },
  { en: 'Water chestnut cake', yue: '馬蹄糕', desc: 'A sweet, translucent cake with a crunchy bite.' },
  { en: 'Osmanthus jelly', yue: '桂花糕', desc: 'A fragrant, lightly sweet jelly with floral notes.' },
  { en: 'Steamed rice with Chinese sausage', yue: '臘腸飯', desc: 'Fluffy rice topped with sweet, savoury sausage.' },
  { en: 'Salt and pepper squid', yue: '椒鹽鮮魷', desc: 'Lightly battered squid tossed with chilli, salt and pepper.' },
  { en: 'Steamed beef tripe', yue: '蒸牛百葉', desc: 'Tender tripe with ginger and spring onion.' },
  { en: 'Bean curd roll with shrimp', yue: '蝦仁腐皮卷', desc: 'A delicate roll of tofu skin around plump shrimp.' },
  { en: 'Baked char siu bun', yue: '焗叉燒包', desc: 'A glossy, golden baked bun with sweet pork inside.' },
  { en: 'Coconut milk pudding', yue: '椰汁糕', desc: 'A soft, cool coconut pudding cut into neat squares.' },
];

export const FREQUENCIES = ['off', 'daily', 'launch'];

// A random dish; `rand` is injectable for tests. `not` avoids repeating the previous dish.
export function pickDish(rand = Math.random, not = null) {
  let d;
  for (let i = 0; i < 5; i++) { d = DISHES[Math.floor(rand() * DISHES.length) % DISHES.length]; if (!not || d.en !== not) break; }
  return d;
}

// Whether the automatic surprise should appear at start-up. `today` is a YYYY-MM-DD string.
export function shouldShow(frequency, lastShownDay, today) {
  if (frequency === 'launch') return true;
  if (frequency === 'daily') return lastShownDay !== today;
  return false;
}
