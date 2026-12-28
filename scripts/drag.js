// Arrastar e soltar com Pointer Events: funciona com mouse, caneta e toque.
// No mouse, arraste a linha toda; no toque, use a alça (para não travar a rolagem).
window.Drag = (function () {
  const THRESHOLD = 5; // px antes de virar arraste
  const EDGE = 70;     // px da borda da janela em que a página rola sozinha
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

  // Executa uma mudança no DOM e anima cada linha da posição antiga até a nova
  function animateMoves(root, mutate) {
    const before = new Map();
    root.querySelectorAll("[data-id]").forEach(el => before.set(el.dataset.id, el.getBoundingClientRect().top));
    mutate();
    if (reduced.matches) return;
    root.querySelectorAll("[data-id]").forEach(el => {
      if (!before.has(el.dataset.id)) return;
      el.getAnimations().forEach(a => a.cancel());
      const delta = before.get(el.dataset.id) - el.getBoundingClientRect().top;
      if (Math.abs(delta) > 1) {
        el.animate([{ transform: `translateY(${delta}px)` }, { transform: "none" }],
          { duration: 160, easing: "ease-out" });
      }
    });
  }

  function init({ root, lists, onDrop, onCancel }) {
    let press = null; // ponteiro pressionado, ainda sem arrastar
    let drag = null;

    root.addEventListener("pointerdown", e => {
      if (drag || e.button !== 0 || !e.isPrimary) return;
      const row = e.target.closest("li[data-id]");
      if (!row || row.classList.contains("editing")) return;
      const onHandle = e.target.closest(".handle");
      if (!onHandle && (e.pointerType !== "mouse" || e.target.closest("button, input"))) return;
      press = { id: e.pointerId, row, x: e.clientX, y: e.clientY };
    });

    window.addEventListener("pointermove", e => {
      if (press && e.pointerId === press.id &&
        Math.hypot(e.clientX - press.x, e.clientY - press.y) > THRESHOLD) start();
      if (!drag || e.pointerId !== drag.pointerId) return;
      drag.y = e.clientY;
      update();
    });

    window.addEventListener("pointerup", e => {
      press = null;
      if (drag && e.pointerId === drag.pointerId) drop();
    });
    window.addEventListener("pointercancel", () => { press = null; cancel(); });
    window.addEventListener("blur", () => { press = null; cancel(); });
    window.addEventListener("keydown", e => {
      if (drag && e.key === "Escape") { e.preventDefault(); cancel(); }
    });

    function start() {
      const { row, id, y } = press;
      press = null;
      if (!row.isConnected) return;
      const rect = row.getBoundingClientRect();
      const ghost = row.cloneNode(true);
      ghost.removeAttribute("data-id");
      ghost.setAttribute("aria-hidden", "true");
      ghost.classList.add("ghost");
      ghost.style.width = rect.width + "px";
      ghost.style.left = rect.left + "px";
      document.body.appendChild(ghost);
      row.classList.add("placeholder");
      document.body.classList.add("dragging");
      // A linha muda de lugar no DOM; a captura fica em um elemento que não muda
      try { document.documentElement.setPointerCapture(id); } catch (err) { /* ponteiro já solto */ }
      drag = { row, ghost, pointerId: id, y, grab: y - rect.top };
      drag.frame = requestAnimationFrame(autoScroll);
    }

    function update() {
      const { row, ghost, y, grab } = drag;
      ghost.style.top = (y - grab) + "px";

      const [open, done] = lists;
      const list = y >= done.closest("section").getBoundingClientRect().top ? done : open;
      // offsetTop ignora a animação em curso, então a posição não oscila
      const pointer = y - list.getBoundingClientRect().top;
      const next = [...list.children].find(li =>
        li !== row && li.offsetTop + li.offsetHeight / 2 > pointer) || null;

      const current = row.nextElementSibling;
      if (row.parentElement === list && current === next) return;
      animateMoves(root, () => list.insertBefore(row, next));
    }

    function autoScroll() {
      if (!drag) return;
      const fromBottom = window.innerHeight - drag.y;
      let step = 0;
      if (drag.y < EDGE) step = -(EDGE - drag.y) / 6;
      else if (fromBottom < EDGE) step = (EDGE - fromBottom) / 6;
      if (step) {
        window.scrollBy(0, step);
        update();
      }
      drag.frame = requestAnimationFrame(autoScroll);
    }

    function finish() {
      const ended = drag;
      drag = null;
      cancelAnimationFrame(ended.frame);
      ended.ghost.remove();
      ended.row.classList.remove("placeholder");
      document.body.classList.remove("dragging");
      try { document.documentElement.releasePointerCapture(ended.pointerId); } catch (err) { /* já solta */ }
      return ended.row;
    }

    function drop() {
      const row = finish();
      const idOf = el => (el ? el.dataset.id : null);
      onDrop({
        id: row.dataset.id,
        done: row.parentElement.dataset.done === "true",
        prevId: idOf(row.previousElementSibling),
        nextId: idOf(row.nextElementSibling)
      });
    }

    function cancel() {
      if (!drag) return;
      finish();
      onCancel();
    }

    return { cancel };
  }

  return { init, animateMoves };
})();
