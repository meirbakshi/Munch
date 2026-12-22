/**
 * Some claude.ai viewers make the page's frame taller than the screen, so "the bottom of the page"
 * is off screen. This watches which part of the frame is actually visible (an IntersectionObserver
 * on a full-frame element measures against the real screen, even inside a frame) and exposes it as
 * --frame-top / --frame-bottom, which the shell, sheets and toasts use as their edges.
 */
export function trackVisibleFrame() {
  if (typeof IntersectionObserver === "undefined") return () => {};
  const probe = document.createElement("div");
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText = "position:fixed;inset:0;pointer-events:none;visibility:hidden;z-index:-1";
  document.body.appendChild(probe);
  const root = document.documentElement.style;
  let last = "";
  const thresholds = Array.from({ length: 201 }, (_, i) => i / 200);
  const io = new IntersectionObserver(([e]) => {
    const r = e.intersectionRect, h = window.innerHeight;
    // ignore readings that can't be the real screen (frame scrolled away, or a tiny sliver)
    if (!e.isIntersecting || r.height < 240) return;
    const top = Math.max(0, Math.round(r.top)), bottom = Math.max(0, Math.round(h - r.bottom));
    const key = top + "/" + bottom;
    if (key === last) return;
    last = key;
    root.setProperty("--frame-top", top + "px");
    root.setProperty("--frame-bottom", bottom + "px");
  }, { threshold: thresholds });
  io.observe(probe);
  // The observer reports only when the visible SHARE of the frame changes. When the frame slides (the keyboard
  // opens and closes) the share stays the same, and a stale reading leaves the tab bar below the screen.
  // Observing again forces a fresh reading: on the events that move the frame, and twice a second as a safety net.
  const measure = () => { if (!document.hidden) { io.unobserve(probe); io.observe(probe); } };
  const events = [[window, "resize"], [window, "pageshow"], [window, "focus"], [document, "visibilitychange"], [document, "focusin"], [document, "focusout"]];
  if (window.visualViewport) events.push([window.visualViewport, "resize"], [window.visualViewport, "scroll"]);
  for (const [t, e] of events) t.addEventListener(e, measure);
  const timer = setInterval(measure, 500);
  return () => { clearInterval(timer); io.disconnect(); probe.remove(); for (const [t, e] of events) t.removeEventListener(e, measure); };
}
