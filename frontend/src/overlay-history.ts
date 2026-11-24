const field = "starterOverlay";
let nextId = 0;
let closing = false;
const pendingRemoval = new Map<number, string>();

function removeCurrentEntry() {
  const id = window.history.state?.[field];
  if (pendingRemoval.get(id) !== window.location.href) return;
  pendingRemoval.delete(id);
  closing = true;
  window.addEventListener("popstate", () => {
    closing = false;
    removeCurrentEntry();
  }, { once: true });
  window.history.back();
}

export function trackOverlay(onBack: () => void) {
  const id = ++nextId;
  let disposed = false;
  let pushed = false;
  let restoring = false;
  const href = window.location.href;

  queueMicrotask(() => {
    if (disposed) return;
    window.history.pushState({ ...window.history.state, [field]: id }, "", href);
    pushed = true;
  });

  function handlePop() {
    if (closing || !pushed || window.location.href !== href) return;
    if (restoring && window.history.state?.[field] === id) {
      restoring = false;
      onBack();
      return;
    }

    // A separate listener handles back from a higher overlay.
    if (activeOverlays.at(-1) !== id || window.history.state?.[field] === id) return;
    restoring = true;
    window.history.forward();
  }

  activeOverlays.push(id);
  window.addEventListener("popstate", handlePop);
  return () => {
    disposed = true;
    window.removeEventListener("popstate", handlePop);
    const index = activeOverlays.indexOf(id);
    if (index !== -1) activeOverlays.splice(index, 1);
    if (pushed && !restoring && window.location.href === href) {
      pendingRemoval.set(id, href);
      if (!closing) removeCurrentEntry();
    }
  };
}

const activeOverlays: number[] = [];

export function clearStaleOverlayEntry() {
  const state = window.history.state;
  if (typeof state?.[field] !== "number" || activeOverlays.includes(state[field])) return;
  pendingRemoval.delete(state[field]);
  delete state[field];
  window.history.replaceState(state, "");
}
