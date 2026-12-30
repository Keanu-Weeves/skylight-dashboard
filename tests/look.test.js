import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { test } from 'node:test'
import { DEFAULT_LOOK, PERSON_COLORS, SCENES, SCENE_GROUPS, THEMES, isDark, isNight, lookVariables, readLook, sceneAt, unusedTone, videoFile, withTones } from '../src/lib/look.js'

const channel = (value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
const luminance = (hex) => [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16) / 255))
  .reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i], 0)
const contrast = (a, b) => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y)
  return (high + 0.05) / (low + 0.05)
}
const readable = (label, text, background, least) =>
  assert.ok(contrast(text, background) >= least, `${label}: ${contrast(text, background).toFixed(2)} is under ${least}`)

for (const [id, theme] of Object.entries(THEMES)) {
  for (const mode of ['light', 'dark']) {
    test(`${theme.name} ${mode} is readable`, () => {
      const v = lookVariables(id, mode === 'dark')
      for (const behind of ['--bg', '--surface', '--raised']) {
        readable(`text on ${behind}`, v['--ink'], v[behind], 7)
        readable(`quiet text on ${behind}`, v['--muted'], v[behind], 4.5)
        readable(`focus ring on ${behind}`, v['--accent'], v[behind], 3)
      }
      readable('text on buttons', v['--on-accent'], v['--accent'], 4.5)
      PERSON_COLORS.forEach(({ name }, i) => {
        readable(`text on ${name}`, v['--ink'], v[`--person-${i}`], 4.5)
        readable(`${name} mark`, v[`--person-${i}-mark`], v['--surface'], 3)
      })
    })
  }
}

test('text is readable on every soft scene', () => {
  const soft = Object.values(SCENES).filter((scene) => scene.colors)
  assert.ok(soft.some((scene) => scene.tone === 'light') && soft.some((scene) => scene.tone === 'dark'))
  for (const { name, tone, colors } of soft) {
    for (const color of colors) readable(name, tone === 'light' ? '#1f1a16' : '#ffffff', color, 5.5)
  }
})

test('every scene is in one group and its files exist', () => {
  const grouped = SCENE_GROUPS.flatMap((group) => group.scenes)
  assert.deepEqual([...grouped].sort(), [...Object.keys(SCENES)].sort())
  for (const { video, large } of Object.values(SCENES).filter((scene) => scene.video)) {
    for (const file of [`${video}.mp4`, `${video}.webp`, ...(large ? [`${video}-large.mp4`] : [])]) assert.ok(existsSync(`public/videos/${file}`), file)
  }
})

test('scene videos are small enough to load quickly and push to GitHub', () => {
  const files = readdirSync('public/videos')
  const used = new Set(Object.values(SCENES).flatMap(({ video, large }) => (large ? [video, `${video}-large`] : [video])))
  for (const file of files) {
    assert.ok(used.has(file.replace(/\.\w+$/, '')), `${file} has no scene`)
    assert.ok(statSync(`public/videos/${file}`).size < (file.endsWith('.webp') ? 200_000 : 5_000_000), `${file} is too big`)
  }
})

test('only screens sharper than 1080p get the large video', () => {
  const large = { video: 'evening', large: true }
  // Width and height in real pixels: a 1080p tablet, one turned upright, a tall phone, and unknown sizes
  for (const size of [[1920, 1200], [1200, 1920], [1080, 2400], [0, 0], [NaN, NaN]]) {
    assert.equal(videoFile(large, ...size), '/videos/evening.mp4', String(size))
  }
  for (const size of [[2560, 1440], [3840, 2160], [2160, 3840]]) {
    assert.equal(videoFile(large, ...size), '/videos/evening-large.mp4', String(size))
  }
  assert.equal(videoFile({ video: 'hearth' }, 3840, 2160), '/videos/hearth.mp4')
})

test('every video scene says which text color it needs', () => {
  for (const { name, video, tone } of Object.values(SCENES)) {
    if (video) assert.ok(['light', 'dark'].includes(tone), name)
  }
})

test('damaged or outdated saved looks fall back to the defaults', () => {
  for (const bad of [null, '', '{', 'null', '7', '"x"', '[]', '{"theme":"toString","mode":1,"scene":"__proto__"}', '{"theme":["ember"],"scene":{}}']) {
    assert.deepEqual(readLook(bad), DEFAULT_LOOK, String(bad))
  }
  assert.deepEqual(readLook('{"sleep":0,"asleep":"scene"}'), { ...DEFAULT_LOOK, sleep: 0, asleep: 'scene' })
  assert.deepEqual(readLook('{"sleep":"5","asleep":["scene"]}'), DEFAULT_LOOK)
  assert.deepEqual(readLook('{"sleep":-1}'), DEFAULT_LOOK)
  assert.deepEqual(readLook('{"theme":"linen","mode":"dark","scene":"gone"}'), { ...DEFAULT_LOOK, theme: 'linen', mode: 'dark' })
})

test('auto turns dark at sunset where the family lives', () => {
  const auto = { ...DEFAULT_LOOK, mode: 'auto' }
  const sun = { sunrise: 7 * 60 + 40, sunset: 17 * 60 + 38 }
  const zone = 'America/New_York'
  const at = (time) => new Date(`2026-12-29T${time}:00-05:00`)
  assert.equal(isDark(auto, at('07:39'), sun, zone), true)
  assert.equal(isDark(auto, at('07:40'), sun, zone), false)
  assert.equal(isDark(auto, at('17:37'), sun, zone), false)
  assert.equal(isDark(auto, at('17:38'), sun, zone), true)
  assert.equal(isDark(auto, at('00:00'), sun, zone), true)
  assert.equal(isDark({ ...auto, mode: 'light' }, at('23:00'), sun, zone), false)
  assert.equal(isDark({ ...auto, mode: 'dark' }, at('12:00'), sun, zone), true)
})

test('auto still works without a usable sunset or time zone', () => {
  const auto = { ...DEFAULT_LOOK, mode: 'auto' }
  const noon = new Date(2026, 5, 1, 12)
  const night = new Date(2026, 5, 1, 23)
  for (const sun of [undefined, null, {}, 'x', { sunrise: 0, sunset: 0 }, { sunrise: NaN, sunset: NaN }, { sunrise: '1', sunset: '2' }]) {
    assert.equal(isDark(auto, noon, sun), false)
    assert.equal(isDark(auto, night, sun, 'Not/AZone'), true)
  }
})

test('a scene that follows the day changes with the time', () => {
  const at = (hour) => sceneAt('day', new Date(2026, 5, 1, hour)).video
  assert.deepEqual([4, 5, 12, 17, 21].map(at), ['night', 'morning', 'afternoon', 'evening', 'night'])
  assert.equal(sceneAt('hearth', new Date()).video, 'hearth')
  assert.equal(sceneAt('none', new Date()).video, undefined)
})

test('chosen colors are kept, even when two people share one', () => {
  const { color } = PERSON_COLORS[4]
  assert.deepEqual(withTones([{ color }, { color: color.toUpperCase() }]).map((m) => m.tone), [4, 4])
})

test('older custom colors move to the nearest free one', () => {
  const people = withTones([{ color: '#3d85c6' }, { color: '#3d85c6' }, { color: '#cccccc' }, { color: null }, { color: 'red' }, {}])
  const tones = people.map((m) => m.tone)
  assert.match(PERSON_COLORS[tones[0]].name, /Sky|Lagoon/)
  assert.equal(new Set(tones).size, tones.length)
  assert.ok(tones.every((tone) => Number.isInteger(tone) && PERSON_COLORS[tone]))
  // A color someone chose is never given to someone else
  assert.notEqual(withTones([{ color: '#3d85c6' }, { color: PERSON_COLORS[7].color }])[0].tone, 7)
})

test('more people than colors still all get one', () => {
  const crowd = withTones(Array.from({ length: 15 }, () => ({ color: '#123456' })))
  assert.ok(crowd.every((m) => PERSON_COLORS[m.tone]))
  assert.ok(PERSON_COLORS[unusedTone(crowd)])
  assert.equal(unusedTone([]), 0)
})

test('screens take every color from the theme', () => {
  const files = ['src', 'src/components'].flatMap((dir) => readdirSync(dir).map((name) => `${dir}/${name}`))
    .filter((file) => /\.(css|jsx)$/.test(file) && !/src\/index\.css/.test(file))
  assert.ok(files.length > 10)
  for (const file of files) {
    const typed = readFileSync(file, 'utf8').match(/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/gi)
    assert.equal(typed, null, `${file} has ${typed}`)
  }
})

test('night hours run past midnight, at home', () => {
  const look = { ...DEFAULT_LOOK, night: true, nightFrom: '21:00', nightTo: '06:00' }
  const at = (time, more) => isNight({ ...look, ...more }, new Date(`2026-12-30T${time}:00-05:00`), 'America/New_York')
  assert.deepEqual(['20:59', '21:00', '23:59', '00:00', '05:59', '06:00', '12:00'].map((t) => at(t)), [false, true, true, true, true, false, false])
  assert.deepEqual(['12:59', '13:00', '14:59', '15:00'].map((t) => at(t, { nightFrom: '13:00', nightTo: '15:00' })), [false, true, true, false])
  assert.equal(at('21:00', { nightTo: '21:00' }), false)
  assert.equal(at('23:00', { night: false }), false)
})

test('damaged night hours go back to the usual ones', () => {
  for (const odd of ['25:00', '9:00', '', null, 21, '21:00:00', '21:60']) assert.equal(readLook(JSON.stringify({ nightFrom: odd })).nightFrom, '21:00')
  assert.equal(readLook('{"night":"yes"}').night, false)
  assert.deepEqual(readLook('{"night":true,"nightFrom":"22:30","nightTo":"07:15"}'), { ...DEFAULT_LOOK, night: true, nightFrom: '22:30', nightTo: '07:15' })
})
