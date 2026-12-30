import { GLOBAL } from '../../client/js/global'

/**
 * Pure helpers for awarding points for player kills.
 */

/**
 * Finds the player who dealt the most damage to a victim.
 * On a tie, the player who landed the final hit wins.
 * @param {Object} damagedBy Map of playerId -> damage dealt.
 * @param {string} lastHitBy Socket ID of the player who landed the killing blow.
 * @returns {string|null} ID of the top damage dealer, or null if there was none.
 */
export function findTopDamager (damagedBy, lastHitBy) {
	let top = null
	let maxDamage = 0
	for (let player in damagedBy) {
		let dealt = damagedBy[player]
		if (dealt <= 0) {
			continue
		}
		if (dealt > maxDamage || (dealt === maxDamage && player === lastHitBy)) {
			maxDamage = dealt
			top = player
		}
	}
	return top
}

/**
 * Computes the score awards for everyone who damaged a player before their death.
 * Every contributor receives GLOBAL.ASSIST_SCORE; the top damage dealer receives
 * enough extra points to bring their total up to GLOBAL.KILL_SCORE.
 * @param {Object} damagedBy Map of playerId -> damage dealt.
 * @param {string} lastHitBy Socket ID of the player who landed the killing blow.
 * @returns {Array<{player: string, increment: number, kill: boolean}>} Awards to distribute.
 */
export function computeKillAwards (damagedBy, lastHitBy) {
	let killer = findTopDamager(damagedBy, lastHitBy)
	let awards = []

	for (let player in damagedBy) {
		if (damagedBy[player] <= 0) {
			continue
		}
		let isKill = (player === killer)
		awards.push({
			player: player,
			increment: isKill ? Math.max(GLOBAL.ASSIST_SCORE, GLOBAL.KILL_SCORE) : GLOBAL.ASSIST_SCORE,
			kill: isKill
		})
	}

	return awards
}
