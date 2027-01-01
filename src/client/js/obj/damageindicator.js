import * as PIXI from 'pixi.js'
import { app, spritesheet, player, worldToStageX, worldToStageY } from '../pixigame'
/**
 * One Tile component of the map.
 */
export class DamageIndicator extends PIXI.Sprite {
	/**
     *
     * @param {*} damageAmount
     * @param {*} posX
     * @param {*} posY
     */
	constructor(damageAmount, posX, posY) {
		super(spritesheet.textures['notexture.png'])

		this.posX = posX
		this.posY = posY
		this.height = 1
		this.width = 1

		// Create text object
		this.text = new PIXI.Text('-' + damageAmount)

		// Set style
		this.text.style = new PIXI.TextStyle({
			fontFamily: 'Aldrich, sans-serif',
			fontSize: 28,
			fill: '#ff5252',
			stroke: '#ffffff',
			strokeThickness: 4
		})

		this.addChild(this.text)
		app.stage.addChild(this)
	}

	/**
     * Draws object in the correct position on the player screen.
     */
	tick() {
		if (player !== undefined) {
			this.x = worldToStageX(this.posX)
			this.y = worldToStageY(this.posY)
		}
	}
}
