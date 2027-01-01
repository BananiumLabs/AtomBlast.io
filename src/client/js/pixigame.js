import * as PIXI from 'pixi.js'
import { keyboard } from './lib/keyboard'
import { GLOBAL } from './global'
import { Player } from './obj/player'
import { hideElement, showElement, selectedBlueprints, updateCompoundButtons, selectedCompound, mouseX, mouseY } from './app'
import { socket, objects, teamColors } from './socket'
import { requestCreateCompound, createTiles } from './obj/create'
import { joystick } from './app'

export var isSetup // True after the stage is fully set up
export var player // The player being controlled by this client
export var screenCenterX // X-coordinate of the center of the screen
export var screenCenterY // Y-coordinate of the center of the screen
export var app // Pixi app
export var spritesheet // Spritesheet containing all sprites that need to be loaded
export var mapLayer // Container for map tiles, softened with a single shared filter

export let mouseDown = false // True if mouse is pressed down
let inGame = false // True after game has begun
let esc, space, blueprintKeys, moveKeys, aimKeys // Key handlers
let streamID = 0 // Current stream compound number. Resets when mouse/space is released; otherwise increments by one every time a compound is created.
let aimOffsetX = 0 // Keyboard aim offset from the mouse cursor
let aimOffsetY = 0

export function loadTextures () {
	if (!isSetup) {
		// Initialization
		let type = (PIXI.utils.isWebGLSupported()) ? 'WebGL' : 'canvas'
		PIXI.utils.sayHello(type)

		// Create a Pixi Application
		app = new PIXI.Application(0, 0, {
			view: document.getElementById('gameView')
		})
		// Add the canvas that Pixi automatically created for you to the HTML document
		// document.body.appendChild(app.view);

		// Renderer settings
		app.renderer.autoResize = true
		app.renderer.resize(window.innerWidth, window.innerHeight)
		screenCenterX = window.innerWidth / 2 - GLOBAL.PLAYER_RADIUS
		screenCenterY = window.innerHeight / 2 - GLOBAL.PLAYER_RADIUS

		// Initiate resource loading
		if (Object.keys(PIXI.loader.resources).length < 1) {
			PIXI.loader
				.add(GLOBAL.SPRITESHEET_DIR)
				.load(registerCallbacks)
		}
	}

	// If already initialized, use existing app variable
	if (isSetup) {
		console.info('Stage already initialized!')
		clearStage()
		registerCallbacks()
	}
}

/**
 * Sets up the stage. Call after init(), and begins the draw() loop once complete.
 */
function registerCallbacks () {
	if (!isSetup) {
		// Set up key listeners
		esc = keyboard(GLOBAL.KEY_ESC)
		space = keyboard(GLOBAL.KEY_SPACE)

		// All the movement keys for easy access
		moveKeys = [
			keyboard(GLOBAL.KEY_A), // Left
			keyboard(GLOBAL.KEY_D), // Right
			keyboard(GLOBAL.KEY_W), // Up
			keyboard(GLOBAL.KEY_S) // Down
		]

		// Set up the blueprint key listeners
		blueprintKeys = [
			keyboard(GLOBAL.KEY_1),
			keyboard(GLOBAL.KEY_2),
			keyboard(GLOBAL.KEY_3),
			keyboard(GLOBAL.KEY_4)
		]

		// Arrow-key aiming (see #34)
		aimKeys = [
			keyboard(GLOBAL.KEY_LEFT),
			keyboard(GLOBAL.KEY_UP),
			keyboard(GLOBAL.KEY_RIGHT),
			keyboard(GLOBAL.KEY_DOWN)
		]

		// Escape key setup
		esc.press = () => {
			if (isFocused()) {
				if (document.activeElement !== document.getElementById('chatInput')) {
					toggleMenu()
				}
				else {
					document.getElementById('chatInput').blur()
				}
			}
		}

		// Chat box styling on select
		document.getElementById('chatInput').onfocus = () => {
			document.getElementById('chatbox').style.boxShadow = '0 6px 22px rgba(0, 0, 0, 0.35), 0 0 18px rgba(149, 117, 255, 0.45)'
		}

		document.getElementById('chatInput').onblur = () => {
			document.getElementById('chatbox').style.boxShadow = ''
		}

		// Bind each blueprint key
		for (let key in blueprintKeys) {
			blueprintKeys[key].press = () => {
				if (isFocused() && inGame) {
					updateCompoundButtons(key)
				}
			}
		}

		// Shooting on space (single press or held stream)
		space.press = () => {
			if (selectedBlueprints[selectedCompound] && selectedBlueprints[selectedCompound].type !== 'stream') {
				shootHandler({ clientX: mouseX + aimOffsetX, clientY: mouseY + aimOffsetY }, false)
			}
		}
		space.release = () => {
			streamID = 0
		}

		// White canvas background with a soft, light grey map layer
		app.renderer.backgroundColor = 0xFFFFFF
		app.stage.scale.set(GLOBAL.VIEW_ZOOM)
		if (mapLayer === undefined) {
			mapLayer = new PIXI.Container()
			let mapFilter = new PIXI.filters.ColorMatrixFilter()
			mapFilter.desaturate()
			mapFilter.brightness(1.4, true)
			mapFilter.contrast(-0.35, true)
			mapLayer.filters = [mapFilter]
			app.stage.addChild(mapLayer)
		}

		// Resize
		window.onresize = () => {
			app.renderer.resize(window.innerWidth, window.innerHeight)
			screenCenterX = window.innerWidth / 2 - GLOBAL.PLAYER_RADIUS
			screenCenterY = window.innerHeight / 2 - GLOBAL.PLAYER_RADIUS
			if (player !== undefined) {
				player.x = screenCenterX / GLOBAL.VIEW_ZOOM
				player.y = screenCenterY / GLOBAL.VIEW_ZOOM
			}
		}

		// Assign spritesheet object
		spritesheet = PIXI.loader.resources[GLOBAL.SPRITESHEET_DIR].spritesheet
		console.log(spritesheet)

		// Begin game loop
		app.ticker.add(delta => draw(delta))
	}

	isSetup = true

	// Draw map
	createTiles()

	showGameUI()
}

/**
 * Called once per frame. Updates all moving sprites on the stage.
 * Also checks key inputs.
 * @param {number} delta Time value from Pixi
 */
function draw (delta) {
	let reticle = document.getElementById('aim-reticle')
	if (inGame && isFocused() && aimKeys !== undefined) {
		// Arrow-key aiming offset (#34); mouse movement resets the offset in app.js
		if (aimKeys[0].isDown) {
			aimOffsetX -= GLOBAL.AIM_STEP
		}
		if (aimKeys[1].isDown) {
			aimOffsetY -= GLOBAL.AIM_STEP
		}
		if (aimKeys[2].isDown) {
			aimOffsetX += GLOBAL.AIM_STEP
		}
		if (aimKeys[3].isDown) {
			aimOffsetY += GLOBAL.AIM_STEP
		}
		reticle.style.display = 'block'
		reticle.style.left = (mouseX + aimOffsetX) + 'px'
		reticle.style.top = (mouseY + aimOffsetY) + 'px'
	}
	else {
		reticle.style.display = 'none'
	}

	// Handle this player and movement
	if (player !== undefined) {
		let mobile = joystick.mobileKey

		// Make sure player is not in chat before checking move
		if (isFocused() && inGame) {
			player.isMoving = moveKeys[0].isDown || moveKeys[1].isDown || moveKeys[2].isDown || moveKeys[3].isDown ||
				mobile.leftDown || mobile.rightDown || mobile.upDown || mobile.downDown

			if ((moveKeys[0].isDown || mobile.leftDown === true) && player.vx > -GLOBAL.MAX_SPEED * player.speedMult) { // Left
				movePlayer('left')
			}
			if ((moveKeys[1].isDown || mobile.rightDown === true) && player.vx < GLOBAL.MAX_SPEED * player.speedMult) { // Right
				movePlayer('right')
			}
			if ((moveKeys[2].isDown || mobile.upDown === true) && player.vy < GLOBAL.MAX_SPEED * player.speedMult) { // Up
				movePlayer('up')
			}
			if ((moveKeys[3].isDown || mobile.downDown === true) && player.vy > -GLOBAL.MAX_SPEED * player.speedMult) { // Down
				movePlayer('down')
			}
		}
		else {
			player.isMoving = false

			// Because the document is not focused disable all keys(Stops moving!)
			for (let key in moveKeys) {
				moveKeys[key].isDown = false
				moveKeys[key].isUp = true
			}
		}

		// Slow down gradually - unaffected by chat input
		if (!moveKeys[2].isDown && !mobile.upDown && !moveKeys[3].isDown && !mobile.downDown) {
			player.vy *= GLOBAL.VELOCITY_STEP
		}
		if (!moveKeys[0].isDown && !mobile.leftDown && !moveKeys[1].isDown && !mobile.rightDown) {
			player.vx *= GLOBAL.VELOCITY_STEP
		}

		// Streams
		if ((space.isDown || mouseDown) && selectedBlueprints[selectedCompound] && selectedBlueprints[selectedCompound].type === 'stream') {
			shootHandler({ clientX: mouseX + aimOffsetX, clientY: mouseY + aimOffsetY }, true)
		}

		// Move player
		player.tick()

		// Send coordinates
		socket.emit('move', {
			type: 'players',
			id: player.id,
			posX: player.posX,
			posY: player.posY,
			vx: player.vx,
			vy: player.vy
		})
	}

	// Handle objects except for this player
	for (let objType in objects) {
		for (let obj in objects[objType]) {
			if (objType !== 'players' || player !== objects[objType][obj]) {
				objects[objType][obj].tick()
			}
		}
	}

	// Damage indicators
	if (objects.di !== undefined) {
		for (let id in objects.di) {
			objects.di[id].tick()
		}
	}
}

/**
 * Shows or hides the in-game menu box
 */
function toggleMenu () {
	if (document.getElementById('menubox').offsetParent === null) {
		showElement('menubox')
	}
	else {
		hideElement('menubox')
	}
}

/**
 * Remove all elements pre-rendered on stage.
 */
function clearStage () {
	for (var i = app.stage.children.length - 1; i >= 0; i--) {
		if (app.stage.children[i] !== mapLayer) {
			app.stage.removeChild(app.stage.children[i])
		}
	}
	if (mapLayer !== undefined) {
		mapLayer.removeChildren()
	}
	objects.tiles = {}
}

/**
 * Destroy everything in PIXI. DANGEROUS avoid!
 */
export function destroyPIXI () {
	app.destroy(true, {
		children: true,
		texture: true,
		baseTexture: true
	})
	PIXI.loader.reset()
	isSetup = false
	app = undefined
}

/**
 * Call this function to hide loading div and show UI
 */
export function showGameUI () {
	// Hide loading screen
	hideElement('loading')
	if (!inGame) {
		showElement('lobby')
	}
}

/**
 * Creates a Player instance once the stage is fully set up and ready.
 * @param {*} data Starting values to assign to the player. Generated from server
 * @returns {Player} The Player object that was created
 */
export function createPlayer (data) {
	if (isSetup) {
		console.log('create player ' + data.id)
		// console.log(data)
		let newPlayer = new Player(spritesheet.textures[teamColors[data.team] + 'player.png'], data.id, data.name, data.room, data.team, data.health, data.posX, data.posY, data.vx, data.vy)
		if (data.id === socket.id) {
			player = newPlayer
		}

		return newPlayer
	}
}

/**
 * Converts a world X coordinate into the zoomed stage coordinate centered on the player.
 */
export function worldToStageX (posX) {
	return screenCenterX / GLOBAL.VIEW_ZOOM + posX - player.posX
}

/**
 * Converts a world Y coordinate into the zoomed stage coordinate centered on the player.
 */
export function worldToStageY (posY) {
	return screenCenterY / GLOBAL.VIEW_ZOOM + player.posY - posY
}

/**
 * If the document is Focused return true otherwise false
 **/
export function isFocused () {
	return document.hasFocus() &&
		document.activeElement !== document.getElementById('chatInput') &&
		document.querySelector('.swal-overlay--show-modal') === null
}

/**
 * Starts the game after lobby closes.
 * @param {boolean} emit True if this client should emit the event to the server.
 * @param {*} teams Array of teams on the scoreboard.
 */
export function startGame (emit, teams) {
	setIngame(true)
	hideElement('lobby')
	showElement('hud')
	if (emit) {
		socket.emit('startGame', {
			start: true
		})
	}

	document.getElementById('gameView').style.cursor = 'none'

	// Init scoreboard
	if (teams !== undefined) {
		// Reset scoreboard from previous rounds
		let board = document.getElementById('score')
		board.innerHTML = '<span class="hud-label">Teams</span>'

		for (let i = 0; i < teams.length; i++) {
			let chip = document.createElement('span')
			chip.className = 'team-chip'
			let score = document.createElement('span')
			score.id = 'team-score-' + i
			score.innerHTML = '0'
			score.style.color = '#' + GLOBAL.TEAM_COLORS[i]
			chip.appendChild(score)
			board.appendChild(chip)
		}

		document.getElementById('player-score-value').innerHTML = '0'
		document.getElementById('health-value').innerHTML = GLOBAL.MAX_HEALTH
		document.getElementById('health-bar-fill').style.width = '100%'
	}
}

/**
 * Sets the value of inGame
 * @param {boolean} newValue Value to set inGame to
 */
export function setIngame (newValue) {
	inGame = newValue
}

/**
 * @returns {boolean} Returns inGame variable
 */
export function getIngame () {
	return inGame
}

/**
 * Called on mouse up from app.js
 * @param {*} e Click event
 */
export function mouseUpHandler (e) {
	mouseDown = true
	if (selectedBlueprints[selectedCompound] && selectedBlueprints[selectedCompound].type !== 'stream') {
		shootHandler(e, false)
	}
}
/**
 * Called on mouse down from app.js
 * @param {*} e Click event
 */
export function mouseDownHandler (e) {
	mouseDown = false
	streamID = 0
}

/**
 * Handles shooting mechanics on mouse/spacebar click/hold.
 * @param {*} e Click event
 * @param {boolean} stream True if sending a stream (such as water); false otherwise.
 */
function shootHandler (e, stream) {
	if (isFocused() && inGame && player !== undefined && !player.spectating && selectedBlueprints[selectedCompound] !== undefined) {
		if (stream) {
			streamID++
		}
		requestCreateCompound(selectedBlueprints[selectedCompound], e.clientX, e.clientY, streamID)
	}
}

/**
 * Resets the keyboard aim offset when the mouse moves.
 */
export function resetAim () {
	aimOffsetX = 0
	aimOffsetY = 0
}

/**
 * Moves the player by changing its velocity.
 * @param {string} direction up, down, left, or right
 */
export function movePlayer (direction) {
	if (player.isMoving) {
		if (direction === 'up') {
			player.vy += GLOBAL.VELOCITY_STEP * player.speedMult
		}
		if (direction === 'down') {
			player.vy += -GLOBAL.VELOCITY_STEP * player.speedMult
		}
		if (direction === 'right') {
			player.vx += GLOBAL.VELOCITY_STEP * player.speedMult
		}
		if (direction === 'left') {
			player.vx += -GLOBAL.VELOCITY_STEP * player.speedMult
		}
	}
}
