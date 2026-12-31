import { GLOBAL, distanceBetween } from '../../client/js/global'
import { getField, setField, incrementField } from '../server'
import { getTeamNumber, smartEmit } from './serverutils'
import { spawnAtom } from './atoms'
import { computeKillAwards, findTopDamager } from './score'

/**
 * ondamage.js
 * Contains functions:
 *  - damage() Runs when a player gets damaged. Updates scores and checks if a player has been killed.
 *  - splash() Runs when a collision needs to cause splash damage. Creates explosion effect and deals extra damage.
 */

/**
 * Changes the health of the player by the amount given.
 * @param {*} data The data sent by the client. Contains:
 *  - damage (number)
 *  - player (id string of player that was hit)
 *  - id (id string of compound)
 *  - sentBy (id string of player that sent compound)
 * @param {string} room This room.
 * @param {*} socket This socket.
 * Must include the player id and amount to damage.
 * Amount must be positive (health boosts are applied directly in compound.js).
 */
export function damage (data, room, socket) {
	let thisRoom = getField(['rooms', room])
	let thisPlayer = thisRoom.players[data.player]

	if (thisPlayer !== undefined && !thisPlayer.dead && !thisPlayer.spectating && data.damage > 0) {
		let effectiveDamage = Math.max(0, data.damage - (thisPlayer.shield || 0))

		if (effectiveDamage > 0) {
			setField(Math.max(0, thisPlayer.health - effectiveDamage), ['rooms', room, 'players', data.player, 'health'])

			// Send damage indicator data
			smartEmit(socket, room, 'serverSendDamageIndicator', {
				damage: effectiveDamage,
				posX: thisPlayer.posX,
				posY: thisPlayer.posY
			})

			// Track damage dealt by enemy players for kill and assist scoring
			if (data.sentBy !== undefined && data.sentBy !== data.player) {
				let attacker = thisRoom.players[data.sentBy]
				if (attacker !== undefined && attacker.team !== thisPlayer.team) {
					let dealt = thisPlayer.damagedBy[data.sentBy] || 0
					setField(dealt + effectiveDamage, ['rooms', room, 'players', data.player, 'damagedBy', data.sentBy])
				}
			}
		}

		// Check if the player has died.
		if (thisPlayer.health <= 0) {
			// console.log(thisRoom.teams.indexOf(socket.handshake.query.team));

			// Releases atoms and deletes the entire atoms array in player
			for (let at in thisPlayer.atomList) {
				for (let i = 0; i < GLOBAL.MAX_DEATH_ATOMS && i < thisPlayer.atomList[at]; i++) {
					spawnAtom(thisPlayer.posX, thisPlayer.posY, at, room, 'all', false)
				}
			}
			for (let at in thisPlayer.atomList) {
				setField(0, ['rooms', room, 'players', data.player, 'atomList', at])
			}

			// Set defense to 0
			setField(0, ['rooms', room, 'players', data.player, 'shield'])

			// Reset position to spawnpoint
			setField(GLOBAL.SPAWN_POINTS[getTeamNumber(room, thisPlayer.team)].x * GLOBAL.GRID_SPACING * 2, ['rooms', room, 'players', data.player, 'posX'])
			setField(GLOBAL.SPAWN_POINTS[getTeamNumber(room, thisPlayer.team)].y * GLOBAL.GRID_SPACING * 2, ['rooms', room, 'players', data.player, 'posY'])
			setField(GLOBAL.MAX_HEALTH, ['rooms', room, 'players', data.player, 'health'])
			setField(true, ['rooms', room, 'players', data.player, 'dead']) // This will be reset when it has been verified that the player has been placed at the proper spawnpoint

			// Send player death info to client only if the player being checked is equal to the player dying
			let pl = getField(['rooms', room, 'players', data.player])

			smartEmit(socket, room, 'serverSendPlayerDeath', { posX: pl.posX, posY: pl.posY, vx: pl.vx, vy: pl.vy }, data.player)

			// Award kill and assist points based on damage dealt, then reset attribution
			let killerID = findTopDamager(thisPlayer.damagedBy, data.sentBy)
			let killer = (killerID !== null) ? thisRoom.players[killerID] : null
			for (let award of computeKillAwards(thisPlayer.damagedBy, data.sentBy)) {
				let scorer = thisRoom.players[award.player]
				if (scorer === undefined) {
					continue
				}
				let teamSlot = getTeamNumber(room, scorer.team)

				incrementField(award.increment, ['rooms', room, 'players', award.player, 'score'])
				if (teamSlot >= 0) {
					incrementField(award.increment, ['rooms', room, 'teams', teamSlot, 'score'])
				}
				smartEmit(socket, room, 'serverSendScoreUpdate', {
					player: award.player,
					teamSlot: teamSlot,
					increment: award.increment,
					kill: award.kill
				})
			}
			setField({}, ['rooms', room, 'players', data.player, 'damagedBy'])

			// Announce death, crediting the player who dealt the most damage
			smartEmit(socket, room, 'serverAnnouncement', {
				message: (killer !== undefined && killer !== null) ? pl.name + ' was obliterated by ' + killer.name : pl.name + ' was obliterated',
				sendingTeam: (killer !== undefined && killer !== null) ? killer.team : pl.team
			})

			// Check if the nucleus has died
			if (getField(['rooms', room, 'tiles', 'n' + getTeamNumber(room, pl.team), 'captured'])) {
				// Announce final death
				smartEmit(socket, room, 'serverAnnouncement', {
					message: 'FINAL KILL!!!',
					sendingTeam: pl.team
				})

				setField(true, ['rooms', room, 'players', data.player, 'spectating'])
			}

			// Check if a team was eliminated
			if (data.id !== undefined) {
				for (let team of getField(['rooms', room, 'teams'])) {
					// console.log(team)
					if (!team.dead) {
						let stillAlive = false
						for (let player of team.players) {
							let member = getField(['rooms', room, 'players', player])
							if (member !== undefined && !member.spectating) {
								stillAlive = true
							}
						}
						if (!stillAlive) {
							// Announce elimination of team
							team.dead = true
							smartEmit(socket, room, 'serverAnnouncement', {
								message: team.name + ' has been eliminated!',
								sendingTeam: team.name
							})

							// Check if a team has won
							let deadCount = 0
							let notDeadTeam = null
							for (let team of getField(['rooms', room, 'teams'])) {
								if (team.dead) {
									deadCount++
								}
								else {
									notDeadTeam = team.name
								}
							}

							console.log(deadCount)
							console.log(notDeadTeam)

							// A team has won!
							if (deadCount === getField(['rooms', room, 'teams']).length - 1) {
								let dataToSend = {
									winner: notDeadTeam
									// teamScore: thisRoom.teams[dataToSend.teamSlot].score
									// other data here TODO post ranking
								}
								smartEmit(socket, room, 'serverSendWinner', dataToSend)
							}
						}
					}
				}
			}
		}
	}
	else {
		console.warn('Player of ID ' + data.player + ' couldn\'t be damaged because they don\'t exist!')
	}
}

export function damageTile (tileID, damageAmount, player, room, socket) {
	incrementField(-damageAmount, ['rooms', room, 'tiles', tileID, 'health'])

	// console.log('tile ' + tileID + ' is now at ' + getField(['rooms', room, 'tiles', tileID, 'health']))
	let hpData = {
		newHealth: getField(['rooms', room, 'tiles', tileID, 'health']),
		tileX: getField(['rooms', room, 'tiles', tileID, 'globalX']),
		tileY: getField(['rooms', room, 'tiles', tileID, 'globalY'])
	}

	smartEmit(socket, room, 'serverSendTileHealth', hpData)

	// Check if tile is fully captured
	if (getField(['rooms', room, 'tiles', tileID, 'health']) <= 0) {
		let teams = getField(['rooms', room, 'teams'])
		for (let i = 0; i < teams.length; i++) {
			if (getField(['rooms', room, 'teams', i]).name === getField(['rooms', room, 'players', player, 'team'])) {
				// Notify clients of texture change
				let data = {
					teamNumber: i,
					tileX: getField(['rooms', room, 'tiles', tileID, 'globalX']),
					tileY: getField(['rooms', room, 'tiles', tileID, 'globalY'])
				}
				smartEmit(socket, room, 'serverSendTileCapture', data)
				let tileCaptureMSG = {
					message: 'A ' + getField(['rooms', room, 'tiles', tileID, 'type']) + ' has been captured by ' + getField(['rooms', room, 'players', player, 'name']),
					sendingTeam: getField(['rooms', room, 'players', player, 'team'])
				}
				smartEmit(socket, room, 'serverAnnouncement', tileCaptureMSG)

				// Set capture status
				setField(true, ['rooms', room, 'tiles', tileID, 'captured'])
				setField(getField(['rooms', room, 'players', player, 'team']), ['rooms', room, 'tiles', tileID, 'owner'])

				// Distribute points
				incrementField(GLOBAL.CAPTURE_SCORE, ['rooms', room, 'teams', i, 'score'])

				// Reset health
				setField(GLOBAL[('MAX_' + getField(['rooms', room, 'tiles', tileID, 'type']) + '_HEALTH').toUpperCase()], ['rooms', room, 'tiles', tileID, 'health'])
				let hpData = {
					newHealth: getField(['rooms', room, 'tiles', tileID, 'health']),
					tileX: getField(['rooms', room, 'tiles', tileID, 'globalX']),
					tileY: getField(['rooms', room, 'tiles', tileID, 'globalY'])
				}
				smartEmit(socket, room, 'serverSendTileHealth', hpData)
				return true
			}
		}
	}
}

/**
 * Deals splash damage to enemy players in a radius and emits an explosion effect (#46).
 * @param {*} data Contains posX, posY, damage, radius, sentBy, excluded (player id), effect (boolean)
 * @param {string} room This room.
 * @param {*} socket This socket.
 */
export function splash (data, room, socket) {
	let thisRoom = getField(['rooms', room])
	let attacker = (data.sentBy !== undefined) ? thisRoom.players[data.sentBy] : undefined
	if (data.sentBy !== undefined && attacker === undefined) {
		return
	}

	let radius = data.radius || GLOBAL.SPLASH_RADIUS
	if (data.effect !== false) {
		smartEmit(socket, room, 'serverSendExplosion', { posX: data.posX, posY: data.posY, radius: radius })
	}

	for (let playerID in thisRoom.players) {
		let target = thisRoom.players[playerID]
		// Environmental damage (no attacker) hits everyone; otherwise skip allies
		if (target.dead || target.spectating || playerID === data.excluded ||
			(attacker !== undefined && target.team === attacker.team)) {
			continue
		}
		if (distanceBetween({ posX: data.posX, posY: data.posY }, target) <= radius) {
			damage({ damage: data.damage, player: playerID, sentBy: data.sentBy }, room, socket)
		}
	}
}
