export function createEngine(canvas, BABYLON) {
  const touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  const engine = new BABYLON.Engine(canvas, true, {
    preserveDrawingBuffer: false,
    stencil: true,
    powerPreference: touch ? 'low-power' : 'high-performance'
  });
  engine.setHardwareScalingLevel(Math.max(touch ? 1.5 : 1, window.devicePixelRatio || 1));
  const resize = () => engine.resize();
  window.addEventListener('resize', resize, { passive: true });
  return { engine, dispose() { window.removeEventListener('resize', resize); engine.dispose(); } };
}
