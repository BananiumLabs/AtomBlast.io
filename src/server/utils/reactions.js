import { BLUEPRINTS } from '../../client/js/obj/blueprints'
import { GLOBAL, distanceBetween, generateID } from '../../client/js/global'
import { getField, setField, deleteObject } from '../server'
import { splash } from './ondamage'

/**
 * Resolves compound-vs-environment and compound-vs-compound reactions once per frame.
 * - Acid pools damage enemy players inside them (#54)
 * - Acid + base compounds neutralize into a burst of water (#53)
 * @param {*} socket A socket connected to the room
 * @param {string} room Name of the room
 */
export function resolveCompoundReactions (socket, room) {
	let compounds = getField(['rooms', room, 'compounds'])
	let list = Object.keys(compounds).map(id => compounds[id])
	let reactions = []

	for (let acid of list) {
		if (acid.blueprint.type !== 'acid') {
			continue
		}

		// Acid trap pool damages enemies inside its radius (#54)
		splash({
			posX: acid.posX,
			posY: acid.posY,
			damage: acid.blueprint.params.damagePerSecond || 1,
			radius: (acid.blueprint.params.size || GLOBAL.SPLASH_RADIUS) / 2,
			sentBy: acid.sender,
			effect: false
		}, room, socket)

		for (let base of list) {
			if (base.blueprint.type !== 'base') {
				continue
			}
			let reach = ((acid.blueprint.params.size || 0) + (base.blueprint.params.size || 0)) / 2
			if (distanceBetween(acid, base) < reach) {
				reactions.push([acid, base])
			}
		}
	}

	// Acid + base -> water radiating outward (#53)
	let water = BLUEPRINTS.basicWater
	for (let pair of reactions) {
		let acid = pair[0]
		let base = pair[1]
		if (compounds[acid.id] === undefined || compounds[base.id] === undefined) {
			continue
		}
		deleteObject('compounds', acid.id, room, socket)
		deleteObject('compounds', base.id, room, socket)

		for (let i = 0; i < 8; i++) {
			let theta = i * Math.PI / 4
			let id = generateID()
			setField({
				id: id,
				posX: acid.posX,
				posY: acid.posY,
				vx: Math.cos(theta) * GLOBAL.ATOM_SPAWN_SPEED,
				vy: Math.sin(theta) * GLOBAL.ATOM_SPAWN_SPEED,
				blueprint: water,
				sendingTeam: 'all',
				sender: undefined
			}, ['rooms', room, 'compounds', id])
		}

		splash({
			posX: acid.posX,
			posY: acid.posY,
			damage: water.params.damage || 1,
			radius: GLOBAL.SPLASH_RADIUS,
			sentBy: undefined,
			effect: true
		}, room, socket)
	}
}
