import { generateID, GLOBAL } from '../../client/js/global'
import { getField, setField } from '../server'
import { initRoom } from './serverinit'

/**
 * Matchmaking system for public and private matches. Runs after initial socket.io
 * server connection, but before initializing the player.
 * @param {*} socket socket.io instance. INDEPENDENT OF PLAYER (any valid socket connection can go here!!!!!)
 * @param {*} io The socket.io server instance
 * @param {string} room Name of room
 * @param {string} team Name of team
 * @returns {{room: string, team: string, validJoin: boolean}} Assigned room/team and join status
 */
export function roomMatchmaker (socket, io, room, team) {
	let validJoin = false // This join attempt was valid.
	let roomType = socket.handshake.query.roomType

	const reject = (msg) => {
		socket.emit('connectionError', { msg: msg })
		socket.disconnect()
		return { room: room, team: team, validJoin: false }
	}

	// Make sure the room you are trying to join is valid
	if (room !== GLOBAL.NO_ROOM_IDENTIFIER && getField(['rooms', room]) !== undefined &&
		(!getField(['rooms', room]).joinable || getField(['rooms', room]).started)) {
		return reject('The room ' + room + ' has started or is full!')
	}

	if (team !== GLOBAL.NO_TEAM_IDENTIFIER && getField(['teams', team]) !== undefined && getField(['teams', team]).room !== undefined) {
		// Make sure everything is compatible
		let teamRoom = getField(['teams', team]).room
		if (getField(['rooms', teamRoom]) !== undefined && getField(['rooms', teamRoom]).type !== roomType) {
			return reject('Your team is playing in a ' + getField(['rooms', teamRoom]).type + ' room, but you are trying to join a ' + roomType + ' room!')
		}
		else if (!getField(['teams', team, 'joinable']) || (getField(['rooms', teamRoom]) && getField(['rooms', teamRoom]).started)) {
			return reject('Your team is already in game or full!')
		}
		else { // is joinable
			validJoin = true
			room = teamRoom

			if (((roomType === '2v2v2v2' || roomType === '2v2') && getField(['teams', team, 'players']).length === 2) || getField(['teams', team, 'players']).length === 4) {
				setField(false, ['teams', team, 'joinable'])
			}
		}
	}
	// Team not found or need to join a random team
	else {
		// Try joining a room
		for (let roomName in getField(['rooms'])) {
			let thisRoom = getField(['rooms', roomName])
			if (roomName.indexOf(roomType) > -1 && thisRoom.joinable && !thisRoom.started) {
				// Auto team
				if (team === GLOBAL.NO_TEAM_IDENTIFIER) {
					for (let i = 0; i < 4; i++) {
						let candidate = roomName + '_' + i
						if (getField(['rooms', roomName, 'teams', candidate]) && getField(['rooms', roomName, 'teams', candidate, 'joinable'])) {
							room = roomName
							team = candidate
						}
					}

					// No random teams are joinable- test if this room can hold another team
					if (team === GLOBAL.NO_TEAM_IDENTIFIER) {
						if (((roomType === '4v4v4v4' || roomType === '2v2v2v2') && thisRoom.teams.length < 4) || thisRoom.teams.length < 2) {
							room = roomName
							team = roomName + '_' + thisRoom.teams.length
						}
					}
				}
				// Custom team
				else if (((roomType === '4v4v4v4' || roomType === '2v2v2v2') && thisRoom.teams.length < 4) || thisRoom.teams.length < 2) {
					room = roomName
				}
			}
		}

		// No matching rooms - must create a new room
		if (room === GLOBAL.NO_ROOM_IDENTIFIER) {
			room = 'NA_' + roomType + '_' + generateID()
			if (team === GLOBAL.NO_TEAM_IDENTIFIER) {
				team = room + '_0'
			}
		}

		// Custom room auto team
		if (team === GLOBAL.NO_TEAM_IDENTIFIER) {
			for (let i = 0; i < 4; i++) {
				let candidate = room + '_' + i
				if (getField(['rooms', room]) && getField(['rooms', room, 'teams', candidate]) && getField(['rooms', room, 'teams', candidate, 'joinable'])) {
					team = candidate
				}
			}
		}
		// No random teams are joinable make a new team in custom room
		if (team === GLOBAL.NO_TEAM_IDENTIFIER) {
			try {
				team = room + '_' + (getField(['rooms', room, 'teams']).length)
			}
			catch (e) {
				team = room + '_0'
			}
		}

		// Make team
		setField({
			room: room,
			players: [],
			joinable: true,
			score: 0
		}, ['teams', team])

		validJoin = true
	}

	// Join custom room
	if (validJoin) {
		// Set up room if it does not exist
		if (getField(['rooms', room]) === undefined || getField(['rooms', room]) === null) {
			initRoom(io, socket, room)
		}

		// Add player to team and keep the room's team roster in sync
		getField(['teams', team, 'players']).push(socket.id)
		let roomTeam = getField(['rooms', room, 'teams']).find(t => t.name === team)
		if (roomTeam !== undefined) {
			if (roomTeam.players.indexOf(socket.id) === -1) {
				roomTeam.players.push(socket.id)
			}
		}
		else {
			getField(['rooms', room, 'teams']).push({ name: team, players: [socket.id], score: 0 })
		}

		socket.join(room, () => {
			console.log('[Server] '.bold.blue + `Player ${socket.handshake.query.name} (${socket.id}) joined room ${room} in team ${team}`.yellow)
		})
	}

	return { room: room, team: team, validJoin: validJoin }
}
