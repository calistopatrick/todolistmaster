// Estado do app: tarefas, histórico, desfazer e gravação no localStorage.
// Nada aqui mexe na tela.
window.Store = (function () {
  const KEY = "todolist.v2";
  const OLD_KEY = "tasks"; // formato da primeira versão: [{ text, star, read }]
  const MAX_HISTORY = 500;
  const MAX_UNDO = 50;

  let state = { tasks: [], history: [] };
  let undoStack = [];
  let lastSaveOk = true;

  function newId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
  }

  function cleanTask(t) {
    return {
      id: String(t.id || newId()),
      text: String(t.text),
      done: Boolean(t.done),
      star: Boolean(t.star),
      due: /^\d{4}-\d{2}-\d{2}$/.test(t.due) ? t.due : ""
    };
  }

  const validTask = t => t && typeof t.text === "string" && t.text.trim() !== "";

  function parse(raw) {
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.tasks)) throw new Error("formato inválido");
    return {
      tasks: data.tasks.filter(validTask).map(cleanTask),
      history: (Array.isArray(data.history) ? data.history : [])
        .filter(h => h && Number.isFinite(h.at) && typeof h.text === "string")
    };
  }

  function load() {
    undoStack = [];
    let raw = null;
    try {
      raw = localStorage.getItem(KEY);
      if (raw) {
        state = parse(raw);
        return;
      }
    } catch (e) {
      // Dados ilegíveis: guarda uma cópia em vez de sobrescrever
      try { if (raw) localStorage.setItem(KEY + ".backup", raw); } catch (e2) { /* sem espaço */ }
    }
    state = { tasks: loadOldTasks(), history: [] };
  }

  // Aproveita as tarefas salvas pela versão anterior
  function loadOldTasks() {
    try {
      const old = JSON.parse(localStorage.getItem(OLD_KEY) || "[]");
      return old.filter(validTask)
        .map(t => cleanTask({ text: t.text, star: t.star, done: t.read }));
    } catch (e) {
      return [];
    }
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      lastSaveOk = true;
    } catch (e) {
      lastSaveOk = false;
    }
  }

  // Toda mudança passa por aqui, então toda mudança pode ser desfeita
  function change(fn) {
    undoStack.push(JSON.stringify(state));
    if (undoStack.length > MAX_UNDO) undoStack.shift();
    fn();
    state.history = state.history.slice(0, MAX_HISTORY);
    save();
  }

  function undo() {
    if (!undoStack.length) return false;
    state = JSON.parse(undoStack.pop());
    save();
    return true;
  }

  function log(type, task, extra) {
    state.history.unshift(Object.assign(
      { id: newId(), at: Date.now(), type, taskId: task.id, text: task.text }, extra));
  }

  const find = id => state.tasks.find(t => t.id === id);

  function add(text, due) {
    const task = cleanTask({ text, due });
    change(() => {
      state.tasks.push(task);
      log("created", task);
    });
    return task;
  }

  function edit(id, text, due) {
    const task = find(id);
    if (!task || (task.text === text && task.due === due)) return false;
    change(() => {
      const from = task.text;
      task.text = text;
      task.due = due;
      log("edited", task, from !== text ? { from } : { due });
    });
    return true;
  }

  function setDone(id, done) {
    const task = find(id);
    change(() => {
      task.done = done;
      log(done ? "done" : "reopened", task);
    });
  }

  function toggleStar(id) {
    const task = find(id);
    change(() => {
      task.star = !task.star;
      log(task.star ? "starred" : "unstarred", task);
    });
  }

  function remove(ids) {
    change(() => {
      ids.forEach(id => log("deleted", find(id), { snapshot: Object.assign({}, find(id)) }));
      state.tasks = state.tasks.filter(t => !ids.includes(t.id));
    });
  }

  function restore(historyId) {
    const entry = state.history.find(h => h.id === historyId);
    if (!entry || !entry.snapshot || find(entry.taskId)) return null;
    const task = cleanTask(entry.snapshot);
    change(() => {
      state.tasks.push(task);
      log("restored", task);
    });
    return task;
  }

  // Coloca a tarefa entre as vizinhas visíveis (nextId abaixo, prevId acima)
  function move(id, done, prevId, nextId) {
    const task = find(id);
    if (!task) return false;
    const rest = state.tasks.filter(t => t !== task);
    let index = rest.length;
    if (nextId) index = rest.findIndex(t => t.id === nextId);
    else if (prevId) index = rest.findIndex(t => t.id === prevId) + 1;
    rest.splice(index, 0, task);

    const sameOrder = rest.every((t, i) => t === state.tasks[i]);
    if (sameOrder && task.done === done) return false;

    change(() => {
      state.tasks = rest;
      if (task.done !== done) {
        task.done = done;
        log(done ? "done" : "reopened", task);
        return;
      }
      const position = rest.filter(t => t.done === done).indexOf(task) + 1;
      // Vários passos seguidos da mesma tarefa viram um só registro
      const last = state.history[0];
      if (last && last.type === "moved" && last.taskId === id && Date.now() - last.at < 5000) {
        state.history.shift();
      }
      log("moved", task, { position });
    });
    return true;
  }

  function clearHistory() {
    change(() => { state.history = []; });
  }

  return {
    KEY, load, undo, add, edit, setDone, toggleStar, remove, restore, move, clearHistory, find,
    get tasks() { return state.tasks; },
    get history() { return state.history; },
    get saved() { return lastSaveOk; }
  };
})();
