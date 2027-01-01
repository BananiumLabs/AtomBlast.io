/**
 * Lightweight procedural sound effects (no external audio assets required, #50).
 */

let audioContext = null
let lastCollectSound = 0
let lastHitSound = 0

function getContext () {
	if (audioContext === null) {
		let AudioCtx = window.AudioContext || window.webkitAudioContext
		if (AudioCtx === undefined) {
			return null
		}
		audioContext = new AudioCtx()
	}
	if (audioContext.state === 'suspended') {
		audioContext.resume()
	}
	return audioContext
}

/**
 * Plays a short ascending chime when collecting an atom.
 */
export function playCollectSfx () {
	let ctx = getContext()
	if (ctx === null || ctx.currentTime - lastCollectSound < 0.15) {
		return
	}
	let now = ctx.currentTime
	lastCollectSound = now
	let osc = ctx.createOscillator()
	let gain = ctx.createGain()
	osc.type = 'sine'
	osc.frequency.setValueAtTime(520, now)
	osc.frequency.exponentialRampToValueAtTime(880, now + 0.09)
	gain.gain.setValueAtTime(0.06, now)
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1)
	osc.connect(gain)
	gain.connect(ctx.destination)
	osc.start(now)
	osc.stop(now + 0.11)
}

/**
 * Plays a short low thud when taking damage.
 */
export function playHitSfx () {
	let ctx = getContext()
	if (ctx === null || ctx.currentTime - lastHitSound < 0.2) {
		return
	}
	let now = ctx.currentTime
	lastHitSound = now
	let osc = ctx.createOscillator()
	let gain = ctx.createGain()
	osc.type = 'triangle'
	osc.frequency.setValueAtTime(180, now)
	osc.frequency.exponentialRampToValueAtTime(60, now + 0.12)
	gain.gain.setValueAtTime(0.12, now)
	gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14)
	osc.connect(gain)
	gain.connect(ctx.destination)
	osc.start(now)
	osc.stop(now + 0.15)
}
