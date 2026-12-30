import { newId } from './newId.js';
import { WEEKDAYS, addToDay, dayFromKey, dayKey, formatDay, homeDay, weekdayOf } from './routines.js';

export const AISLES = ['Produce', 'Dairy & Fridge', 'Meat', 'Pantry', 'Household', 'Other'];
const LONGEST = 100;

/** The next seven days at home, each with its meals. */
export function weekMenu(meals, now, timeZone) {
  const today = homeDay(now, timeZone);
  const mealDay = (meal) => {
    if (meal.planned_on) return dayFromKey(meal.planned_on);
    const weekday = WEEKDAYS.indexOf(meal.day_of_week); // saved by an older version, which only knew the weekday
    return weekday < 0 ? null : addToDay(today, (weekday - weekdayOf(today) + 7) % 7);
  };
  return Array.from({ length: 7 }, (_, i) => {
    const day = addToDay(today, i);
    return {
      day,
      key: dayKey(day),
      weekday: WEEKDAYS[weekdayOf(day)],
      date: new Date(day).getUTCDate(),
      name: formatDay(day, { weekday: 'long', month: 'long', day: 'numeric' }),
      meals: meals.filter((meal) => mealDay(meal) === day),
    };
  });
}

const words = (list) => new RegExp(`\\b(${list})\\b`, 'i');
// The first match wins, so items that would fool a later rule come first
const AISLE_WORDS = [
  ['Produce', words('green beans?')],
  ['Household', words('soaps?|paper|towels?|detergent|sponges?|trash|foil|shampoo|conditioner|tooth\\w+|batter(y|ies)|clean\\w*|bleach|wipes|diapers?|napkins?|tissues?|light ?bulbs?')],
  ['Pantry', words('(peanut|almond|nut) butter|coconut milk|broth|stock|canned|cans?|sauces?|paste|soups?|juice|dried|chips?|crackers?|jam|jelly|ketchup|mustard|mayo\\w*|powder|vinegar|spices?|salt|black pepper|breads?|bagels?|buns?|rolls?|tortillas?|rice|pastas?|spaghetti|noodles?|mac(aroni)? (and|&|n) cheese|cereal|oats?|oatmeal|flour|sugar|oil|beans?|lentils?|coffee|tea|snacks?|popcorn|pretzels?|cookies?|honey|syrup|nuts?|almonds?')],
  ['Meat', words('chicken|beef|steaks?|pork|turkey|bacon|sausages?|ham|hamburgers?|hot dogs?|meatballs?|lamb|fish|salmon|shrimp|tuna|cod|tilapia')],
  ['Dairy & Fridge', words('milk|cheese|cheddar|mozzarella|parmesan|yogh?urts?|butter|cream|creamer|eggs?|tofu|hummus')],
  ['Produce', words('apples?|bananas?|\\w*berr(y|ies)|grapes?|lemons?|limes?|oranges?|peach(es)?|pears?|plums?|mango(es)?|melons?|watermelons?|pineapples?|cherr(y|ies)|avocados?|tomato(es)?|potato(es)?|onions?|garlic|ginger|carrots?|celery|lettuce|spinach|kale|cabbage|peppers|bell pepper|jalape[nñ]os?|broccoli|cauliflower|cucumbers?|zucchini|squash|eggplants?|corn|peas|mushrooms?|herbs?|basil|cilantro|parsley|salad|fruit|veg\\w*')],
];

/** The likely aisle for something that was typed. */
export const aisleFor = (name) => AISLE_WORDS.find(([, pattern]) => pattern.test(name))?.[0] ?? 'Other';

/** Rows for things that aren't on the list yet, each in its likely aisle. */
export const newGroceries = (names) => names.map((item_name) => ({ id: newId(), item_name, category: aisleFor(item_name), is_checked: false }));

const UNITS = 'pounds?|lbs?|ounces?|oz|grams?|g|kg|ml|l|cups?|tbsp|tsp|tablespoons?|teaspoons?|cans?|bags?|box(?:es)?|bottles?|jars?|packs?|packages?|bunch(?:es)?|dozen|gallons?|gal|quarts?|pints?|cloves?|heads?|loa(?:f|ves)';
const AMOUNT = new RegExp(`^(?:an? |[\\d½¼¾⅓⅔][\\d\\s/.½¼¾⅓⅔-]*\\s)(?:\\([^)]*\\)\\s*)?(?:(?:${UNITS})\\b\\.?\\s*)?(?:of )?`);

/** Two items with the same key are the same thing, so "2 avocados" is already on a list with "Avocado". */
export function itemKey(name) {
  const plain = String(name ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  const thing = plain.replace(AMOUNT, '').trim() || plain;
  return thing.replace(/s$/, '').replace(/e$/, '').replace(/y$/, 'i');
}

function uniqueItems(names) {
  const seen = new Set();
  return names.filter((name) => {
    const key = itemKey(name);
    if (!key || seen.has(key)) return false;
    return seen.add(key);
  });
}

/** Separate items from text with commas or new lines. */
export const splitItems = (text) => uniqueItems(text.split(/[,\n]/).map((item) => item.trim().slice(0, LONGEST)));

/** The ingredients from these lists that aren't in groceries yet. */
export function missingItems(ingredientLists, groceries) {
  const have = new Set(groceries.map((item) => itemKey(item.item_name)));
  return uniqueItems(ingredientLists.flatMap((list) => list ?? [])).filter((name) => !have.has(itemKey(name)));
}

/** Sorts typed items into new ones, ones in the cart that are needed again, and ones already on the list. */
export function sortNewItems(names, groceries) {
  const result = { add: [], back: [], already: [] };
  for (const name of names) {
    const same = groceries.filter((item) => itemKey(item.item_name) === itemKey(name));
    const waiting = same.find((item) => !item.is_checked);
    if (waiting) result.already.push(waiting);
    else if (same.length) result.back.push(same[0]);
    else result.add.push(name);
  }
  return result;
}

/** What's left to buy, aisle by aisle, and what's already in the cart. */
export function groceriesByAisle(groceries) {
  const aisles = new Map(AISLES.map((name) => [name, []]));
  for (const item of groceries) {
    if (item.is_checked) continue;
    const name = item.category || 'Other';
    if (!aisles.has(name)) aisles.set(name, []);
    aisles.get(name).push(item);
  }
  return {
    aisles: [...aisles].filter(([, items]) => items.length).map(([name, items]) => ({ name, items })),
    cart: groceries.filter((item) => item.is_checked),
  };
}
