// The hero lens: a circle that follows the pointer and reveals the "how Google reads it" layer.
// Idles along a slow path when the pointer is away; holds still with reduced motion.
export function mountLens(root) {
  if (!root) return () => {};
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let x = 0.62, y = 0.4, tx = x, ty = y, pointer = false, raf, t0 = performance.now();
  const set = () => {
    root.style.setProperty("--x", (x * 100).toFixed(2) + "%");
    root.style.setProperty("--y", (y * 100).toFixed(2) + "%");
    root.querySelector(".layer.code").style.setProperty("--x", (x * 100).toFixed(2) + "%");
    root.querySelector(".layer.code").style.setProperty("--y", (y * 100).toFixed(2) + "%");
  };
  const size = () => {
    const r = Math.max(70, Math.min(130, root.clientWidth * 0.21));
    root.style.setProperty("--r", r + "px");
    root.querySelector(".layer.code").style.setProperty("--r", r + "px");
  };
  const move = (e) => {
    const b = root.getBoundingClientRect();
    tx = Math.min(0.95, Math.max(0.05, (e.clientX - b.left) / b.width));
    ty = Math.min(0.95, Math.max(0.05, (e.clientY - b.top) / b.height));
    pointer = true;
  };
  const leave = () => { pointer = false; };
  const tick = (now) => {
    if (!pointer) {
      const t = (now - t0) / 1000;
      tx = 0.5 + Math.sin(t * 0.42) * 0.3;
      ty = 0.47 + Math.sin(t * 0.67 + 1) * 0.3;
    }
    x += (tx - x) * 0.12; y += (ty - y) * 0.12;
    set();
    raf = requestAnimationFrame(tick);
  };
  size(); set();
  const ro = new ResizeObserver(size); ro.observe(root);
  if (!reduce) {
    root.addEventListener("pointermove", move);
    root.addEventListener("pointerleave", leave);
    raf = requestAnimationFrame(tick);
  }
  return () => { cancelAnimationFrame(raf); ro.disconnect(); root.removeEventListener("pointermove", move); root.removeEventListener("pointerleave", leave); };
}
