// Narrow, checked integration points into Octy-10's single-file renderer.
// Fail at build time whenever a new upstream revision moves an anchor.
export function integrate(text, shader) {
  function edit(anchor, next) {
    const offset = text.indexOf(anchor);
    if (offset === -1 || text.indexOf(anchor, offset + anchor.length) !== -1)
      throw Error('Renderer anchor missing or ambiguous: ' + anchor.slice(0, 65));
    text = text.slice(0, offset) + next + text.slice(offset + anchor.length);
  }
  edit('var ge=`xmas-tree`,', 'var ge=globalThis.__noelScope,');
  edit('uniform float uAspect;', 'uniform float uAspect;\nuniform float uVeil;');
  edit('  float auroraBoost =', shader + '\n  float auroraBoost =');
  edit('background:e(t,n.background,[`uAspect`', 'background:e(t,n.background,[`uVeil`,`uAspect`');
  edit('t.uniform1f(a.uAspect,r/i)', 't.uniform1f(a.uVeil,e.veil),t.uniform1f(a.uAspect,r/i)');
  // Avoid undefined smoothstep edges on mobile GPUs.
  edit('smoothstep(1.12, 0.58, vUv.y)', '(1.0 - smoothstep(0.58, 1.12, vUv.y))');

  const start = 'static observedAttributes=[`data-theme`,`data-palette`];';
  edit(start, start + `
  noelVeil = 1;
  noelGoal = 1;
  noelBare = false;
  noelEco = false;
  noelResize() { this.#x(); }
  noelCount() {
    return new Promise(resolve => this.#o.enqueue(() => resolve(this.#n.count)));
  }
  noelScene(mode, speed = null) {
    if (this.#n.focused >= 0) this.#ee();
    this.#R();
    this.#X(mode);
    this.#n.steer(this.#e ? null : speed);
  }
  noelFocus(index) { this.#$(index); }
  noelRelease() { this.#ee(); }
  noelFlash() { this.#Q(); }
  noelSnap() {
    this.#T();
    return new Promise((resolve, reject) => this.#i.toBlob(
      b => b ? resolve(b) : reject(Error('PNG encoding failed')), 'image/png'));
  }
  `);
  // Keep one frame clock. Visibility suspend, reduced motion and pausing also
  // apply to the projector. A slower cadence is opt-in and can be changed live.
  edit('Math.min(devicePixelRatio,ln)', 'Math.min(devicePixelRatio,this.noelEco?1.25:ln)');
  edit('let t=e-this.#d;this.#d=e,this.#ce(e)', `
    let t=e-this.#d;
    if (this.noelEco && t<32) { this.#u=requestAnimationFrame(this.#w);return }
    this.noelVeil += (this.noelGoal - this.noelVeil) * Math.min(1,t/320);
    this.noelAdvance?.(Math.min(t,100));
    this.#d=e,this.#ce(e)`);
  edit('this.#a?.draw(this.#n.frame(e.width,e.height,t))', `
    const frame=this.#n.frame(e.width,e.height,t);
    frame.veil=this.noelVeil;
    if(this.noelBare) frame.cardCount=0;
    this.#a?.draw(frame)`);
  edit('let t=this.#n.focused<0?this.#n.hit(...e):-1', 'let t=!this.noelBare&&this.#n.focused<0?this.#n.hit(...e):-1');
  edit('let n=this.#n.hit(...t);', 'let n=this.noelBare?-1:this.#n.hit(...t);');
  edit('r=this.#n.nearest(...n,t*pn)', 'r=this.noelBare?-1:this.#n.nearest(...n,t*pn)');
  // The scene queue includes all pending image decodes. Don't report success
  // until the IndexedDB transaction has committed, or silently lose a photo.
  edit('n++,Te(e).catch(()=>void 0)', 'n++;await Te(e).catch(()=>globalThis.__noelStorageFailed())');
  edit('o.onsuccess=()=>i(o.result),o.onerror=()=>a(o.error)',
    'o.transaction.oncomplete=()=>i(o.result),o.transaction.onabort=()=>a(o.transaction.error),o.onerror=()=>a(o.error)');
  edit('Te(r.media).catch(()=>void 0)', 'await Te(r.media).catch(()=>globalThis.__noelStorageFailed())');
  edit('Ee(n.media.id).catch(()=>void 0)', 'await Ee(n.media.id).catch(()=>globalThis.__noelStorageFailed())');
  edit('Oe(e).catch(()=>void 0)', 'await Oe(e).catch(()=>globalThis.__noelStorageFailed())');
  edit('ke().catch(()=>void 0)', 'await ke().catch(()=>globalThis.__noelStorageFailed())');
  // Improve portrait framing without cropping the star or moving the hit map.
  edit('U={height:8.4,width:5.2}', 'U={height:8.4,width:4.88}');
  return text;
}
