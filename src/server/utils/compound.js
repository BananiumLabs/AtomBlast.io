/**
 * Manages compound creation and behavior.
 * Moved from clientside compound.js
 */
import { GLOBAL, getCurrTile, generateID } from '../../client/js/global'
import { BLUEPRINTS } from '../../client/js/obj/blueprints'
import { canCraft, spawnAtom } from './atoms'
import { spawnRadioactive } from './radioactive'
import { splash } from './ondamage'
import { getField, incrementField, setField, deleteObject } from '../server'
import { addExperience } from './experience'

/**
  * Checks if a compound can be created, deducts craft material, and returns the new compound.
  * Does NOT add the new compound to the objects array.
  * @param data - Data sent from the client.
  *  - blueprint: The key of the blueprint in BLUEPRINTS (clients cannot define custom stats)
  *  - sendingTeam: Team of the player who sent this
  *  - mousePos: Mouse position of the player who sent this. Contains x and y components
  *  - sender: Player who sent this
  *  - streamID: number indicating the consecutive compounds requested on this current mouse hold.
  * @param {string} room - The name of the room
  * @param thisPlayer - The current player instance
  * @param socket - socket.io instance. INDEPENDENT OF PLAYER (any valid socket connection can go here!!!!!)
  */
export function createCompound (data, room, thisPlayer, socket) {
	// Resolve blueprint serverside so clients cannot forge stats (#67)
	let blueprint = (typeof data.blueprint === 'string') ? BLUEPRINTS[data.blueprint] : undefined
	if (blueprint === undefined || !canCraft(thisPlayer, room, blueprint)) {
		return false
	}

	// Calculate velocities based on cursor position
	let theta = Math.atan2(data.mousePos.y, data.mousePos.x)
	let newCompound = {
		id: generateID(),
		posX: thisPlayer.posX + GLOBAL.PLAYER_RADIUS,
		posY: thisPlayer.posY - GLOBAL.PLAYER_RADIUS,
		vx: thisPlayer.vx + blueprint.params.speed * Math.cos(theta),
		vy: thisPlayer.vy + blueprint.params.speed * Math.sin(theta),
		blueprint: blueprint,
		sendingTeam: thisPlayer.team,
		sender: thisPlayer.id
	}
	// Add functionality for specific blueprint types
	if (blueprint.type === 'speed') {
		incrementField(blueprint.params.speedFactor * (1 / thisPlayer.speedMult), ['rooms', room, 'players', thisPlayer.id, 'speedMult'])
	}
	else if (blueprint.type === 'health') {
		incrementField(blueprint.params.healthModifier, ['rooms', room, 'players', thisPlayer.id, 'health'])
		let newHealth = getField(['rooms', room, 'players', thisPlayer.id, 'health'])
		if (newHealth > GLOBAL.MAX_HEALTH) {
			setField(GLOBAL.MAX_HEALTH, ['rooms', room, 'players', thisPlayer.id, 'health'])
		}
	}
	else if (blueprint.type === 'defense') {
		setField(blueprint.params.defenseModifier, ['rooms', room, 'players', thisPlayer.id, 'shield'])
	}
	else if (blueprint.type === 'block' || blueprint.type === 'acid') {
		newCompound.vx = newCompound.vy = 0
	}

	// Remove atoms from inventory
	if (!data.streamID || data.streamID % blueprint.params.compoundsPerCraft === 0 || data.streamID === 1) {
		for (let atom in blueprint.atoms) {
			incrementField(-blueprint.atoms[atom], ['rooms', room, 'players', thisPlayer.id, 'atomList', atom])
		}
	}

	return newCompound
}

/**
 * Checks compound behavior based on compound type. Runs once a frame.
 * @param {number} compound compound object
 * @param {string} room Name of room
 * @param socket - socket.io instance. INDEPENDENT OF PLAYER (any valid socket connection can go here!!!!!)
 */
export function tickCompound (compound, room, socket) {
	// TODO
	switch (compound.blueprint.type) {
		case 'flammable':
			if (getCurrTile(compound) === 'F' && !compound.ignited) {
				setField(true, ['rooms', room, 'compounds', compound.id, 'ignited'])
			}
			break
		case 'radioactive': {
			let params = compound.blueprint.params
			splash({
				posX: compound.posX,
				posY: compound.posY,
				damage: params.damagePerSecond,
				radius: params.radiationRadius,
				sentBy: undefined,
				effect: false
			}, room, socket)

			// Alpha decay releases helium and (optionally) a daughter isotope (#56)
			let age = getField(['rooms', room, 'time', 'frames']) - (compound.createdAt || 0)
			if (age >= params.decayFrames) {
				let x = compound.posX
				let y = compound.posY
				let product = params.decayProduct
				deleteObject('compounds', compound.id, room, socket)
				spawnAtom(x, y, 'he', room, 'all', false)
				if (product !== null && product !== undefined) {
					spawnRadioactive(room, product, x, y, true)
				}
			}
			break
		}
	}

	if (compound.blueprint.params.evaporate) {
		if (getCurrTile(compound) === 'F') {
			deleteObject('compounds', compound.id, room, socket)
		}
	}
}
