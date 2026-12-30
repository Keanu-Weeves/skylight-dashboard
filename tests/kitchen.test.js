import assert from 'node:assert/strict'
import { test } from 'node:test'
import { aisleFor, groceriesByAisle, itemKey, missingItems, sortNewItems, splitItems, weekMenu } from '../src/lib/kitchen.js'

const NY = 'America/New_York'
const NOW = new Date('2026-12-31T04:30:00Z') // Wednesday night the 30th at home, already Thursday in UTC

test('the menu is the next seven real days at home, across a new year', () => {
  const week = weekMenu([], NOW, NY)
  assert.deepEqual(week.map((d) => d.key), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05'])
  assert.deepEqual([week[0].weekday, week[0].date, week[2].date], ['Wed', 30, 1])
})

test('meals land on their date, and undated ones from the old app on their next weekday', () => {
  const meals = [
    { id: 1, title: 'Tacos', planned_on: '2027-01-02' }, { id: 2, title: 'Last week', planned_on: '2026-12-26', day_of_week: 'Sat' },
    { id: 3, title: 'Next month', planned_on: '2027-02-02' }, { id: 4, title: 'Old', day_of_week: 'Wed' }, { id: 5, title: 'Older', planned_on: null, day_of_week: 'Tue' },
    { id: 6, title: 'Lost', day_of_week: 'Someday' }, { id: 7, title: 'Popcorn', planned_on: '2027-01-02' }, { id: 8, title: 'Odd', planned_on: 'soon' },
  ]
  const week = weekMenu(meals, NOW, NY)
  assert.deepEqual(week.map((d) => d.meals.map((m) => m.id)), [[4], [], [], [1, 7], [], [], [5]])
})

test('aisles: whole words, and the trap items', () => {
  const expected = {
    Produce: ['Honeycrisp apples', 'green beans', 'eggplant', 'butternut squash', 'sweet potatoes', 'bell peppers', 'garlic', 'strawberries', 'cherry tomatoes'],
    'Dairy & Fridge': ['2% milk', 'cream cheese', 'Eggs', 'butter', 'strawberry yogurt', 'cheddar'],
    Meat: ['chicken thighs', 'ham', 'ground beef', 'hot dogs', 'salmon'],
    Pantry: ['peanut butter', 'chicken broth', 'tomato sauce', 'coconut milk', 'hot dog buns', 'potato chips', 'graham crackers', 'egg noodles', 'mac and cheese', 'black beans', 'olive oil', 'apple juice'],
    Household: ['dish soap', 'toothpaste', 'paper towels', 'AA batteries', 'trash bags'],
    Other: ['birthday candles', '', 'Champagne'],
  }
  for (const [aisle, items] of Object.entries(expected)) for (const item of items) assert.equal(aisleFor(item), aisle, item)
})

test('typing a list splits it, tidies it and drops repeats', () => {
  assert.deepEqual(splitItems(' milk, Apples,\n dish soap ,, apple\r\n'), ['milk', 'Apples', 'dish soap'])
  assert.deepEqual(splitItems(' , \n'), [])
  assert.equal(splitItems('x'.repeat(500))[0].length, 100)
})

test('the same thing written differently is the same item', () => {
  for (const [a, b] of [['2 avocados', 'Avocado'], ['1 lb ground beef', 'ground beef'], ['Tomatoes', 'tomato'], ['berries', 'Berry'], ['cookie', '3 cookies'], ['a bag of rice', 'rice'], ['1/2 cup sugar', 'sugar'], ['2 (15 oz) cans black beans', 'black beans']]) assert.equal(itemKey(a), itemKey(b), `${a} and ${b}`)
  for (const [a, b] of [['2% milk', 'milk'], ['7up', 'up'], ['chicken', 'chicken broth'], ['pea', 'pear'], ['42', '43']]) assert.notEqual(itemKey(a), itemKey(b), `${a} and ${b}`)
})

test('only ingredients that are not on the list or in the cart are missing', () => {
  const groceries = [{ item_name: 'Avocados', is_checked: false }, { item_name: 'Tortillas', is_checked: true }]
  assert.deepEqual(missingItems([['2 avocados', 'tortillas', 'Beef'], ['beef', 'Limes'], null], groceries), ['Beef', 'Limes'])
})

test('new items: what is on the list is left alone, and what is in the cart comes back', () => {
  const list = [{ id: 1, item_name: 'Milk', is_checked: false }, { id: 2, item_name: 'Eggs', is_checked: true }]
  assert.deepEqual(sortNewItems(['milk', 'egg', 'Bread'], list), { add: ['Bread'], back: [list[1]], already: [list[0]] })
})

test('groceries are grouped in shop order, unknown aisles last, and nothing is lost', () => {
  const item = (id, category, is_checked = false) => ({ id, category, is_checked, item_name: 'x' })
  const list = [item(1, 'Other'), item(2, 'Bakery'), item(3, 'Produce'), item(4, null), item(5, 'Produce', true), item(6, 'constructor')]
  const { aisles, cart } = groceriesByAisle(list)
  assert.deepEqual(aisles.map((a) => [a.name, a.items.map((i) => i.id)]), [['Produce', [3]], ['Other', [1, 4]], ['Bakery', [2]], ['constructor', [6]]])
  assert.deepEqual(cart.map((i) => i.id), [5])
})
