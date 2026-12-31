/**
 * Mobile Joystick - Utilizes nippleJS
 * Created 12 January 2019
 */

import nipplejs from 'nipplejs'

export default class VirtualJoystick {
	// Use this constructor during init of game
	constructor(params) {
		this.mobileKey = {
			leftDown: false,
			upDown: false,
			rightDown: false,
			downDown: false
		}

		let options = {
			zone: document.getElementById('zone_joystick'),
			color: 'red'
		}
		let manager = nipplejs.create(options)
		let self = this

		// Movement is applied in pixigame.js draw() using mobileKey state
		manager.on('added', function (evt, nipple) {
			nipple.on('plain:left', function () {
				self.mobileKey.leftDown = true
				self.mobileKey.rightDown = false
			})
			nipple.on('plain:right', function () {
				self.mobileKey.rightDown = true
				self.mobileKey.leftDown = false
			})
			nipple.on('plain:up', function () {
				self.mobileKey.upDown = true
				self.mobileKey.downDown = false
			})
			nipple.on('plain:down', function () {
				self.mobileKey.downDown = true
				self.mobileKey.upDown = false
			})
			nipple.on('end', function () {
				self.mobileKey.leftDown = false
				self.mobileKey.upDown = false
				self.mobileKey.rightDown = false
				self.mobileKey.downDown = false
			})
		}).on('removed', function (evt, nipple) {
			nipple.off('start move end dir plain')
		})
	}
}
