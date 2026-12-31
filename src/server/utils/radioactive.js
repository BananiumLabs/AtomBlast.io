import { GLOBAL, generateID } from '../../client/js/global'
import { BLUEPRINTS } from '../../client/js/obj/blueprints'
import { getField, setField } from '../server'

/**
 * Spawns a rare radioactive compound at a random tile in the room (#56).
 * @param {string} room Name of the room
 * @param {string} blueprintKey Key in BLUEPRINTS (default: uranium)
 * @param {number} posX Optional x position
 * @param {number} posY Optional y position
 * @param {boolean} force Ignore the simultaneous radioactive limit (used for decay products)
 */
export function spawnRadioactive (room, blueprintKey = 'uranium', posX, posY, force = false) {
	let blueprint = BLUEPRINTS[blueprintKey]
	if (blueprint === undefined || blueprint.type !== 'radioactive') {
		return false
	}

	let compounds = getField(['rooms', room, 'compounds'])
	if (!force) {
		let count = Object.keys(compounds).filter(id => compounds[id].blueprint.type === 'radioactive').length
		if (count >= GLOBAL.MAX_RADIOACTIVE) {
			return false
		}
	}

	let x = posX
	let y = posY
	if (x === undefined || y === undefined) {
		let tiles = Object.values(getField(['rooms', room, 'tiles']))
		if (tiles.length === 0) {
			return false
		}
		let tile = tiles[Math.floor(Math.random() * tiles.length)]
		x = tile.globalX * GLOBAL.GRID_SPACING * 2 + GLOBAL.GRID_SPACING
		y = tile.globalY * GLOBAL.GRID_SPACING * 2 - GLOBAL.GRID_SPACING
	}

	let id = generateID()
	setField({
		id: id,
		posX: x,
		posY: y,
		vx: 0,
		vy: 0,
		blueprint: blueprint,
		sendingTeam: 'all',
		sender: undefined,
		createdAt: getField(['rooms', room, 'time', 'frames'])
	}, ['rooms', room, 'compounds', id])

	return true
}
