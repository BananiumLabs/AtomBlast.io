import { GLOBAL } from './global'
import { computeKillAwards, findTopDamager } from '../../server/utils/score'

test('no damage contributors produces no awards', () => {
	expect(findTopDamager({}, 'a')).toBeNull()
	expect(computeKillAwards({}, 'a')).toEqual([])
})

test('sole attacker receives the kill award', () => {
	expect(findTopDamager({ a: 40 }, 'a')).toBe('a')
	expect(computeKillAwards({ a: 40 }, 'a')).toEqual([
		{ player: 'a', increment: GLOBAL.KILL_SCORE, kill: true }
	])
})

test('top damage dealer gets kill score and other contributors get assist score', () => {
	let awards = computeKillAwards({ a: 20, b: 60, c: 30 }, 'b')
	expect(awards).toEqual([
		{ player: 'a', increment: GLOBAL.ASSIST_SCORE, kill: false },
		{ player: 'b', increment: GLOBAL.KILL_SCORE, kill: true },
		{ player: 'c', increment: GLOBAL.ASSIST_SCORE, kill: false }
	])
	expect(findTopDamager({ a: 20, b: 60, c: 30 }, 'b')).toBe('b')
})

test('ties are broken in favor of the final hitter', () => {
	expect(findTopDamager({ a: 50, b: 50 }, 'b')).toBe('b')
	expect(findTopDamager({ b: 50, a: 50 }, 'b')).toBe('b')
	expect(findTopDamager({ a: 50, b: 50 }, 'unknown')).toBe('a')
})

test('non-positive damage entries are ignored', () => {
	expect(findTopDamager({ a: 0, b: -5 }, 'a')).toBeNull()
	expect(computeKillAwards({ a: 0, b: -5, c: 10 }, 'c')).toEqual([
		{ player: 'c', increment: GLOBAL.KILL_SCORE, kill: true }
	])
})
