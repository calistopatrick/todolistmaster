// Interface: desenha o estado do Store e liga os eventos da tela.
(function () {
  const $ = id => document.getElementById(id);
  const main = $("main");
  const openList = $("open-list");
  const doneList = $("done-list");
  const input = $("new-task-input");
  const dueInput = $("new-task-due");

  let filter = "all";
  let query = "";
  let editing = null; // { id, text, due } enquanto uma tarefa é editada

  /* ---------- Utilitários ---------- */

  // Cria elementos sem innerHTML, para o texto do usuário nunca virar HTML
  function el(tag, props, ...children) {
    const node = document.createElement(tag);
    Object.entries(props || {}).forEach(([k, v]) => {
      if (k in node) node[k] = v;
      else node.setAttribute(k, v);
    });
    node.append(...children.filter(c => c !== null));
    return node;
  }

  function icon(name) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    const use = document.createElementNS(ns, "use");
    use.setAttribute("href", "#i-" + name);
    svg.setAttribute("aria-hidden", "true");
    svg.append(use);
    return svg;
  }

  function iconButton(action, name, label) {
    return el("button", {
      type: "button", className: "icon-btn " + action, "data-action": action,
      "aria-label": label, title: label
    }, icon(name));
  }

  const normalize = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  function isoDay(offset) {
    const d = new Date();
    d.setDate(d.getDate() + (offset || 0));
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
  }

  function shortDate(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    const options = { day: "numeric", month: "short" };
    if (y !== new Date().getFullYear()) options.year = "numeric";
    return new Date(y, m - 1, d).toLocaleDateString("pt-BR", options);
  }

  function dueLabel(due) {
    if (due === isoDay(0)) return "Hoje";
    if (due === isoDay(1)) return "Amanhã";
    return shortDate(due);
  }

  /* ---------- Tarefas ---------- */

  function visible(task) {
    if (filter === "star" && !task.star) return false;
    if (filter === "today" && !(task.due && task.due <= isoDay(0))) return false;
    return normalize(task.text).includes(normalize(query.trim()));
  }

  function taskRow(task) {
    if (editing && editing.id === task.id) return editRow(task);

    const late = !task.done && task.due && task.due < isoDay(0);
    const handle = iconButton("handle", "grip", `Mover ${task.text}`);
    handle.classList.add("handle");
    handle.title = "Arraste, ou use as setas ↑ e ↓";

    const check = el("input", {
      type: "checkbox", checked: task.done, className: "check", "data-action": "check",
      "aria-label": `Concluir ${task.text}`
    });

    const content = el("div", { className: "content" },
      el("span", { className: "text" }, task.text),
      task.due ? el("span", { className: "due" + (late ? " late" : "") },
        (late ? "Atrasada: " : "Prazo: ") + dueLabel(task.due)) : null);

    const star = iconButton("star", task.star ? "starfill" : "star", "Importante");
    star.setAttribute("aria-pressed", task.star);

    return el("li", { "data-id": task.id, className: task.done ? "is-done" : "" },
      handle, check, content,
      el("div", { className: "actions" }, star,
        iconButton("edit", "edit", "Editar"), iconButton("delete", "trash", "Excluir")));
  }

  function editRow(task) {
    const text = el("input", {
      type: "text", value: editing.text, maxLength: 200, "aria-label": "Texto da tarefa", "data-action": "edit-text"
    });
    const due = el("input", { type: "date", value: editing.due, "data-action": "edit-due" });
    text.addEventListener("input", () => { editing.text = text.value; });
    due.addEventListener("input", () => { editing.due = due.value; });

    const form = el("form", { className: "edit-form", noValidate: true },
      text,
      el("label", { className: "date-field" }, "Prazo ", due),
      el("button", { type: "submit", className: "primary", "data-action": "save" }, "Salvar"),
      el("button", { type: "button", className: "text-btn", "data-action": "cancel-edit" }, "Cancelar"));
    form.addEventListener("submit", e => { e.preventDefault(); saveEdit(); });
    return el("li", { "data-id": task.id, className: "editing" }, form);
  }

  function emptyMessage() {
    if (query.trim()) return `Nenhuma tarefa a fazer com “${query.trim()}”.`;
    if (filter === "star") return "Nada marcado como importante. Use a estrela em uma tarefa.";
    if (filter === "today") return "Nada vence hoje.";
    if (Store.tasks.length) return "Tudo concluído.";
    return "Sua lista está vazia. Escreva a primeira tarefa acima.";
  }

  function render() {
    dragging.cancel();
    if (editing && !Store.find(editing.id)) editing = null;

    // Lembra o foco para devolvê-lo depois de redesenhar
    const active = document.activeElement;
    const focusRow = active && active.closest && active.closest("li[data-id]");
    const focus = focusRow && { id: focusRow.dataset.id, action: active.dataset.action };

    const shown = Store.tasks.filter(t => visible(t) || (editing && editing.id === t.id));
    const open = shown.filter(t => !t.done);
    const done = shown.filter(t => t.done);

    Drag.animateMoves(main, () => {
      openList.replaceChildren(...open.map(taskRow));
      doneList.replaceChildren(...done.map(taskRow));
    });
    if (focus) focusOn(focus.id, focus.action);

    $("open-count").textContent = open.length || "";
    $("done-count").textContent = done.length || "";
    $("open-empty").textContent = open.length ? "" : emptyMessage();
    $("done-section").classList.toggle("is-empty", done.length === 0);

    const total = Store.tasks.length;
    const finished = Store.tasks.filter(t => t.done).length;
    const label = total
      ? `${finished} de ${plural(total, "tarefa concluída", "tarefas concluídas")}`
      : "Nenhuma tarefa ainda";
    $("progress-text").textContent = label;
    $("progress-fill").style.transform = `scaleX(${total ? finished / total : 0})`;
    $("progress").setAttribute("aria-valuemax", total || 1);
    $("progress").setAttribute("aria-valuenow", finished);
    $("progress").setAttribute("aria-valuetext", label);

    document.querySelectorAll("[data-filter]").forEach(b =>
      b.setAttribute("aria-pressed", b.dataset.filter === filter));

    renderHistory();
  }

  function focusOn(id, action) {
    const row = main.querySelector(`li[data-id="${CSS.escape(id)}"]`);
    const target = row && row.querySelector(`[data-action="${action}"]`);
    if (target) target.focus({ preventScroll: true });
    return row;
  }

  /* ---------- Histórico ---------- */

  const ACTIONS = {
    created: () => "Criada",
    done: () => "Concluída",
    reopened: () => "Reaberta",
    starred: () => "Marcada como importante",
    unstarred: () => "Desmarcada como importante",
    moved: h => `Movida para a posição ${h.position}`,
    deleted: () => "Excluída",
    restored: () => "Restaurada",
    edited: h => {
      if (h.from) return `Editada, antes era “${h.from}”`;
      return h.due ? `Prazo mudou para ${shortDate(h.due)}` : "Prazo removido";
    }
  };

  function dayName(date) {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    if (date.toDateString() === new Date().toDateString()) return "Hoje";
    if (date.toDateString() === yesterday.toDateString()) return "Ontem";
    return date.toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" });
  }

  function renderHistory() {
    const type = $("history-filter").value;
    const entries = Store.history.filter(h => ACTIONS[h.type] && (type === "all" || h.type === type));
    const nodes = [];
    const restorable = new Set(); // só a exclusão mais recente de cada tarefa
    let day = "";
    let list = null;

    entries.forEach(h => {
      const date = new Date(h.at);
      if (dayName(date) !== day) {
        day = dayName(date);
        list = el("ol", {});
        nodes.push(el("h3", {}, day), list);
      }
      let restore = null;
      if (h.snapshot && !Store.find(h.taskId) && !restorable.has(h.taskId)) {
        restorable.add(h.taskId);
        restore = el("button", {
          type: "button", className: "text-btn", "data-restore": h.id, "aria-label": `Restaurar ${h.text}`
        }, icon("restore"), "Restaurar");
      }
      list.append(el("li", { className: "event " + h.type },
        el("time", { dateTime: date.toISOString() },
          date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })),
        el("div", {},
          el("p", { className: "event-text" }, h.text),
          el("p", { className: "event-action" }, ACTIONS[h.type](h)),
          restore)));
    });

    if (!nodes.length) {
      nodes.push(el("p", { className: "empty" }, Store.history.length
        ? "Nenhuma ação desse tipo."
        : "O que você criar, concluir, mover ou excluir aparece aqui."));
    }
    $("history-list").replaceChildren(...nodes);
    $("history-clear").hidden = Store.history.length === 0;
  }

  // Em telas estreitas o histórico abre por cima da lista
  function toggleHistory(open) {
    document.body.classList.toggle("history-visible", open);
    main.inert = open;
    $(open ? "history-close" : "history-open").focus();
  }

  /* ---------- Avisos ---------- */

  let toastTimer;
  function toast(message, canUndo) {
    if (!Store.saved) {
      message = "Não foi possível salvar neste navegador. Libere espaço ou saia do modo privado.";
      canUndo = false;
    }
    $("toast-text").textContent = message;
    $("toast-undo").hidden = !canUndo;
    $("toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $("toast").hidden = true; }, 6000);
  }

  function update(message) {
    render();
    toast(message, true);
  }

  function undo() {
    if (!Store.undo()) return;
    render();
    toast("Ação desfeita", false);
  }

  /* ---------- Ações ---------- */

  function startEdit(id) {
    const task = Store.find(id);
    editing = { id, text: task.text, due: task.due };
    render();
    const row = focusOn(id, "edit-text");
    row.querySelector("input").select();
  }

  function stopEdit() {
    const id = editing.id;
    editing = null;
    render();
    focusOn(id, "edit");
  }

  function saveEdit() {
    const text = editing.text.trim();
    if (!text) {
      toast("A tarefa precisa de um texto. Para removê-la, use Excluir.", false);
      return;
    }
    const changed = Store.edit(editing.id, text, editing.due);
    stopEdit();
    if (changed) toast("Tarefa atualizada", true);
  }

  $("new-task-form").addEventListener("submit", e => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) {
      $("new-task-error").textContent = "Escreva a tarefa antes de adicionar.";
      input.setAttribute("aria-invalid", "true");
      input.focus();
      return;
    }
    const task = Store.add(text, dueInput.value);
    input.value = "";
    dueInput.value = "";
    if (!visible(task)) { // o filtro atual esconderia a tarefa nova
      filter = "all";
      query = $("search").value = "";
    }
    update("Tarefa adicionada");
    input.focus();
  });

  input.addEventListener("input", () => {
    $("new-task-error").textContent = "";
    input.removeAttribute("aria-invalid");
  });

  main.addEventListener("click", e => {
    const button = e.target.closest("[data-action]");
    const row = e.target.closest("li[data-id]");
    if (!button || !row) return;
    const id = row.dataset.id;

    switch (button.dataset.action) {
      case "check": {
        const done = button.checked;
        Store.setDone(id, done);
        update(done ? "Tarefa concluída" : "Tarefa reaberta");
        break;
      }
      case "star":
        Store.toggleStar(id);
        update(Store.find(id).star ? "Marcada como importante" : "Desmarcada como importante");
        break;
      case "edit": startEdit(id); break;
      case "cancel-edit": stopEdit(); break;
      case "delete": {
        const neighbor = row.nextElementSibling || row.previousElementSibling;
        Store.remove([id]);
        update("Tarefa excluída");
        if (neighbor) focusOn(neighbor.dataset.id, "delete");
        else input.focus();
        break;
      }
    }
  });

  main.addEventListener("dblclick", e => {
    const row = e.target.closest("li[data-id]");
    if (row && e.target.closest(".content")) startEdit(row.dataset.id);
  });

  main.addEventListener("keydown", e => {
    if (e.key === "Escape" && editing && e.target.closest(".editing")) stopEdit();

    // Alternativa ao mouse: setas movem a tarefa quando a alça está em foco
    if (!e.target.closest(".handle") || !["ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    const row = e.target.closest("li");
    const up = e.key === "ArrowUp";
    const other = up ? row.previousElementSibling : row.nextElementSibling;
    if (!other) return;
    const id = row.dataset.id;
    Store.move(id, Store.find(id).done, up ? null : other.dataset.id, up ? other.dataset.id : null);
    render();
    const moved = focusOn(id, "handle");
    moved.scrollIntoView({ block: "nearest" });
    $("live").textContent =
      `Posição ${[...moved.parentElement.children].indexOf(moved) + 1} de ${moved.parentElement.children.length}`;
  });

  const dragging = Drag.init({
    root: main,
    lists: [openList, doneList],
    onCancel: () => render(),
    onDrop({ id, done, prevId, nextId }) {
      const task = Store.find(id);
      const wasDone = task.done;
      if (!Store.move(id, done, prevId, nextId)) return render();
      update(done === wasDone ? "Tarefa movida" : done ? "Tarefa concluída" : "Tarefa reaberta");
    }
  });

  document.querySelector(".filters").addEventListener("click", e => {
    if (!e.target.dataset.filter) return;
    filter = e.target.dataset.filter;
    render();
  });

  $("search").addEventListener("input", e => { query = e.target.value; render(); });

  // Exclui só as concluídas que estão à vista, respeitando filtro e busca
  $("clear-done").addEventListener("click", () => {
    const ids = Store.tasks.filter(t => t.done && visible(t)).map(t => t.id);
    if (!ids.length) return;
    Store.remove(ids);
    update(plural(ids.length, "tarefa excluída", "tarefas excluídas"));
  });

  $("history-filter").addEventListener("change", renderHistory);
  $("history-clear").addEventListener("click", () => { Store.clearHistory(); update("Histórico limpo"); });
  $("history-open").addEventListener("click", () => toggleHistory(true));
  $("history-close").addEventListener("click", () => toggleHistory(false));
  $("history-list").addEventListener("click", e => {
    const button = e.target.closest("[data-restore]");
    if (button && Store.restore(button.dataset.restore)) update("Tarefa restaurada");
  });

  $("toast-undo").addEventListener("click", undo);

  document.addEventListener("keydown", e => {
    const typing = e.target.matches("input:not([type=checkbox]), select");
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z" && !typing) {
      e.preventDefault();
      undo();
    }
    if (e.key === "Escape" && document.body.classList.contains("history-visible")) toggleHistory(false);
  });

  // Se a janela crescer com o histórico aberto, a lista volta a ficar ativa
  window.matchMedia("(min-width: 960px)").addEventListener("change", e => {
    if (e.matches) {
      document.body.classList.remove("history-visible");
      main.inert = false;
    }
  });

  $("theme-toggle").addEventListener("click", () => {
    const root = document.documentElement;
    const current = root.dataset.theme ||
      (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    root.dataset.theme = current === "dark" ? "light" : "dark";
    try { localStorage.setItem("todolist.theme", root.dataset.theme); } catch (e) { /* vale só nesta visita */ }
  });

  // Mantém abas abertas em sincronia e atualiza "Hoje" quando o dia vira
  window.addEventListener("storage", e => {
    if (e.key === Store.KEY || e.key === null) { Store.load(); render(); }
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) render(); });

  Store.load();
  render();
})();
