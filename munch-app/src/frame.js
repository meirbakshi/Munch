/**
 * Some claude.ai viewers make the page's frame taller than the screen, so "the bottom of the page"
 * is off screen. This watches which part of the frame is actually visible (an IntersectionObserver
 * on a full-frame element measures against the real screen, even inside a frame) and exposes it as
 * --frame-top / --frame-bottom, which the shell, sheets and toasts use as their edges.
 */
const STATUS_BAR = 62, HOME_INDICATOR = 34; // iPhone 17 Pro, in points

/**
 * In the Claude iPhone app the whole web view can run past the bottom of the screen: the page starts under
 * the status bar but is still given (about) the full screen's height. Nothing inside the page can see that,
 * so it's worked out from the screen's size. Returns how much of the page's bottom is off screen, or null
 * when the page ends above the screen's edge (or this isn't an iPhone held upright).
 */
export function overflowBelowScreen({ iphone, screenWidth, screenHeight, width, height, insetTop }) {
  if (!iphone || Math.abs(width - screenWidth) > 1 || screenHeight < 800) return null;
  const top = insetTop > 0 ? 0 : STATUS_BAR; // with an inset, the page is drawn behind the status bar
  const over = Math.round(top + height - screenHeight);
  return over >= 0 ? over : null;
}

export function trackVisibleFrame() {
  if (typeof IntersectionObserver === "undefined") return () => {};
  const probe = document.createElement("div");
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText = "position:fixed;inset:0;pointer-events:none;visibility:hidden;z-index:-1";
  document.body.appendChild(probe);
  const inset = document.createElement("div");
  inset.setAttribute("aria-hidden", "true");
  inset.style.cssText = "position:fixed;top:0;width:0;height:env(safe-area-inset-top,0px);visibility:hidden;pointer-events:none";
  document.body.appendChild(inset);
  const root = document.documentElement.style;
  let last = "";
  const thresholds = Array.from({ length: 201 }, (_, i) => i / 200);
  const io = new IntersectionObserver(([e]) => {
    const r = e.intersectionRect, h = window.innerHeight;
    // ignore readings that can't be the real screen (frame scrolled away, or a tiny sliver)
    if (!e.isIntersecting || r.height < 240) return;
    const top = Math.max(0, Math.round(r.top)), seen = Math.max(0, Math.round(h - r.bottom));
    const over = overflowBelowScreen({
      iphone: /iPhone/.test(navigator.userAgent), screenWidth: screen.width, screenHeight: screen.height,
      width: window.innerWidth, height: h, insetTop: inset.offsetHeight,
    });
    const bottom = Math.max(seen, over ?? 0);
    const key = top + "/" + bottom + "/" + (over != null);
    if (key === last) return;
    last = key;
    root.setProperty("--frame-top", top + "px");
    root.setProperty("--frame-bottom", bottom + "px");
    if (over != null) root.setProperty("--safe-bottom", `max(env(safe-area-inset-bottom, 0px), ${HOME_INDICATOR}px)`);
    else root.removeProperty("--safe-bottom");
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
  return () => { clearInterval(timer); io.disconnect(); probe.remove(); inset.remove(); for (const [t, e] of events) t.removeEventListener(e, measure); };
}
