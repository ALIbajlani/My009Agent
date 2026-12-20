// Animator: plays the state it is given on the current character, with a short crossfade.
// It never decides the state; that is the state controller's job in the main process.
import { poseFor, blendPose, mapClips, resolveClip } from './pose.js';

const FADE_SECONDS = 0.3;

function ease(k) {
  return k * k * (3 - 2 * k);
}

export class Animator {
  constructor(character) {
    this.character = character;
    this.state = null;
    this.from = null;
    this.changedAt = 0;
    this.lastPose = null;
    this.lastTime = null;
    this.facing = 0;
    this.clipMap = character.mixer ? mapClips(character.clips.map(c => c.name)) : {};
    this.action = null;
  }

  clipFor(state) {
    const name = resolveClip(this.clipMap, state);
    return name ? this.character.clips.filter(c => c.name === name)[0] : null;
  }

  // Crossfades to the model clip for this state, if the model has one.
  playClip(state) {
    const mixer = this.character.mixer;
    if (!mixer) { return; }
    const clip = this.clipFor(state);
    if (!clip) {
      if (this.action) { this.action.fadeOut(FADE_SECONDS); this.action = null; }
      return;
    }
    const next = mixer.clipAction(clip);
    if (next === this.action) { return; }
    next.reset().fadeIn(FADE_SECONDS).play();
    if (this.action) { this.action.fadeOut(FADE_SECONDS); }
    this.action = next;
  }

  // anim: state to show; t: seconds; direction: 1 right, -1 left; amp: 0 still, 1 full motion.
  update(anim, t, direction, amp) {
    if (anim !== this.state) {
      this.from = this.lastPose;
      this.state = anim;
      this.changedAt = t;
      this.playClip(anim);
    }
    const target = poseFor(anim, t, amp);
    const k = amp > 0 && this.from ? ease(Math.min(1, (t - this.changedAt) / FADE_SECONDS)) : 1;
    const pose = blendPose(this.from || target, target, k);
    this.lastPose = pose;

    const wantFacing = anim === 'WALK' ? direction * 0.6 : 0;
    this.facing = amp > 0 ? this.facing + (wantFacing - this.facing) * 0.15 : wantFacing;

    if (this.character.mixer && amp > 0) {
      const dt = this.lastTime === null ? 0 : Math.min(0.1, Math.max(0, t - this.lastTime));
      this.character.mixer.update(dt);
    }
    this.lastTime = t;
    this.character.applyPose(pose, this.facing, !!this.action, anim);
  }
}
