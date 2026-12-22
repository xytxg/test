// Unit of time is milliseconds of visible animation. No background timers.
// One scene cycle: the star lights, the tree opens, each print comes forward,
// then the prints hang back on the tree. Navigation is also available mid-loop.
export function createShow(count, scene, status) {
  let phase = 'start', remaining = 0, index = -1, paused = false, closed = false;
  const motion = (state, ms) => {
    phase = state;
    remaining = ms;
    status({ phase, index, count, paused });
  };
  function take(i) {
    if (closed || !count) return;
    index = (i + count) % count;
    if (phase !== 'gap' && phase !== 'print') scene.noelScene('galaxy', 0.09);
    scene.noelFocus(index);
    motion('print', scene.dataset.focus === 'video' ? 7500 : 4200);
  }
  function nextPhase() {
    switch (phase) {
      case 'start':
        index = -1;
        scene.noelScene('tree', 0.22);
        scene.noelFlash();
        motion('tree', 2450);
        break;
      case 'tree':
        scene.noelScene('galaxy', 0.16);
        motion('sky', count ? 2000 : 4900);
        break;
      case 'sky':
      case 'gap':
        if (index + 1 < count) take(index + 1);
        else {
          scene.noelScene('tree', 0.19);
          motion('return', 3050);
        }
        break;
      case 'print':
        scene.noelRelease();
        motion('gap', 840);
        break;
      case 'return':
        phase = 'start';
        nextPhase();
        break;
    }
  }
  nextPhase();
  return {
    advance(dt) {
      if (!closed && !paused && (remaining -= dt) <= 0) nextPhase();
    },
    pause() {
      if (closed) return;
      paused = !paused;
      status({ phase, index, count, paused });
    },
    step(direction) {
      if (closed) return;
      if (count) take(index < 0 ? (direction > 0 ? 0 : count - 1) : index + direction);
      else {
        phase = phase === 'tree' ? 'tree' : 'start';
        nextPhase();
      }
    },
    close(mode) {
      if (closed) return;
      closed = true;
      scene.noelScene(mode);
    },
  };
}
