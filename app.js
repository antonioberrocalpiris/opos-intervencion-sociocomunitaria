import { topics, questions, guides, sequences, cases, topicReferences } from './data.js?v=4';
import { filterCycles, filterLaws, normalizeSearch, scoreQuestions, selectQuestions, shuffle, validateImport } from './logic.js?v=5';
import { legislation, stages } from './oposicion.js?v=5';
import { cycles } from './ciclos.js?v=4';
import { officialTopics } from './temario-oficial.js?v=4';
import { parsePrivateIndex, searchPrivateDocuments, searchDocumentIndex } from './material-search.js?v=2';
import { documentIndex } from './indice-material.js';

const $ = id => document.getElementById(id);
const make = (tag, text, className) => {
  const element = document.createElement(tag);
  if (text != null) element.textContent = text;
  if (className) element.className = className;
  return element;
};
const storageKey = 'sociocomunitaria-material-v1';
let personal = [];
try {
  const stored = JSON.parse(localStorage.getItem(storageKey) || '[]');
  if (!Array.isArray(stored)) throw new Error('La biblioteca guardada no tiene un formato válido.');
  personal = stored.map(item => {
    if (typeof item.id !== 'string' || !item.id.startsWith('personal-')) throw new Error('Un tema guardado no tiene identificador válido.');
    return { ...validateImport(item), id: item.id };
  });
  if (new Set(personal.map(item => item.id)).size !== personal.length) throw new Error('Hay identificadores duplicados.');
} catch (error) {
  $('import-status').textContent = `No se ha podido cargar la biblioteca: ${error.message}. No se ha modificado el almacenamiento.`;
  $('storage-warning').textContent = $('import-status').textContent;
  $('storage-warning').hidden = false;
}
let storageSafe = !$('import-status').textContent;
function savePersonal(next) {
  if (!storageSafe) throw new Error('No se puede sobrescribir una biblioteca que no se ha podido leer. Recupera una copia válida.');
  try { localStorage.setItem(storageKey, JSON.stringify(next)); }
  catch (error) { throw new Error(`No se pudo guardar en el navegador: ${error.message}`); }
  personal = next;
}
function allTopics() {
  return [...topics, ...personal.map(item => ({ id: item.id, title: item.title, intro: 'Material propio', origin: 'propio' }))];
}
function allQuestions() {
  return [...questions, ...personal.flatMap(item => item.questions.map((q, index) => ({ ...q, id: `${item.id}-${index}`, topic: item.id })))];
}
function topicTitle(id) { return allTopics().find(topic => topic.id === id)?.title || 'Tema no disponible'; }
function sourceElement(source) {
  if (source.startsWith('https://')) {
    const link = make('a', 'Consultar fuente oficial ↗');
    link.href = source;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return link;
  }
  return make('small', source);
}
function referenceElements(topic) {
  const refs = topicReferences[topic] || [];
  if (!refs.length) return make('p', 'Material propio: la fuente debe proporcionarla quien lo importe.', 'muted');
  const group = make('div', null, 'source-list');
  group.append(make('p', 'Referencias para contextualizar y contrastar; las actividades y esquemas son propuestas originales.', 'muted'));
  for (const ref of refs) {
    const link = make('a', `${ref.label} ↗`);
    link.href = ref.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    group.append(link);
  }
  return group;
}
function questionSources(q) {
  const group = make('div');
  group.append(sourceElement(q.source));
  if (!q.source.startsWith('https://')) group.append(referenceElements(q.topic));
  return group;
}

function refreshFilters() {
  for (const id of ['topic-filter', 'exercise-filter']) {
    const select = $(id);
    const selected = select.value;
    select.replaceChildren(make('option', id === 'topic-filter' ? 'Todos los temas con preguntas' : 'Todos los bloques'));
    select.firstChild.value = 'all';
    const bank = allQuestions();
    for (const topic of allTopics()) {
      if (id === 'topic-filter' && !bank.some(q => q.topic === topic.id)) continue;
      if (id === 'exercise-filter' && !sequences.some(e => e.topic === topic.id) && !cases.some(e => e.topic === topic.id)) continue;
      const option = make('option', `${topic.title} · ${topic.origin}`);
      option.value = topic.id;
      select.append(option);
    }
    if (id === 'exercise-filter') {
      const option = make('option', 'Supuesto aportado · violencia de género');
      option.value = 'supuesto-privado';
      select.append(option);
    }
    select.value = [...select.options].some(option => option.value === selected) ? selected : 'all';
  }
  $('topic-count').textContent = String(topics.length);
  $('question-count').textContent = String(allQuestions().length);
}

function showPanel(id) {
  if (!document.querySelector(`.tab[data-panel="${id}"]`)) return;
  for (const button of document.querySelectorAll('.tab')) {
    const active = button.dataset.panel === id;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  for (const panel of document.querySelectorAll('.panel')) panel.hidden = panel.id !== id;
}
document.querySelectorAll('.tab').forEach(button => button.addEventListener('click', () => {
  showPanel(button.dataset.panel);
  history.replaceState(null, '', `#${button.dataset.panel}`);
}));
window.addEventListener('hashchange', () => showPanel(location.hash.slice(1)));
showPanel(location.hash.slice(1) || 'practica');

let quiz = null;
$('start').addEventListener('click', () => {
  const count = Number($('count').value);
  const selected = selectQuestions(allQuestions(), $('topic-filter').value, count);
  if (selected.length < count) {
    $('quiz-error').textContent = `Hay ${selected.length} preguntas disponibles con ese filtro. Elige una cantidad menor o cambia de tema.`;
    return;
  }
  $('quiz-error').textContent = '';
  quiz = { items: selected, index: 0, answers: {}, mode: $('mode').value, answered: false };
  $('results').hidden = true;
  $('quiz').hidden = false;
  renderQuestion();
  $('quiz').scrollIntoView({ behavior: 'smooth', block: 'start' });
});
function renderQuestion() {
  const q = quiz.items[quiz.index];
  quiz.answered = false;
  $('quiz-label').textContent = quiz.mode === 'practice' ? 'PRÁCTICA GUIADA' : 'AUTOCOMPROBACIÓN';
  $('question-text').textContent = q.prompt;
  $('question-topic').textContent = topicTitle(q.topic);
  $('quiz-progress').textContent = `${quiz.index + 1} / ${quiz.items.length}`;
  $('progress-bar').style.width = `${100 * quiz.index / quiz.items.length}%`;
  $('feedback').hidden = true;
  $('feedback').replaceChildren();
  $('next').hidden = true;
  $('blank').hidden = false;
  $('options').replaceChildren();
  for (const option of shuffle(q.options.map((text, index) => ({ text, index })))) {
    const button = make('button', option.text, 'option');
    button.type = 'button';
    button.addEventListener('click', () => answer(option.index));
    $('options').append(button);
  }
}
function answer(choice) {
  if (quiz.answered) return;
  quiz.answered = true;
  const q = quiz.items[quiz.index];
  quiz.answers[q.id] = choice;
  for (const button of $('options').children) button.disabled = true;
  $('blank').hidden = true;
  $('next').hidden = false;
  $('next').textContent = quiz.index === quiz.items.length - 1 ? 'Ver resultados →' : 'Siguiente →';
  if (quiz.mode === 'practice') {
    $('feedback').append(make('strong', choice == null ? 'En blanco' : choice === q.answer ? '¡Bien hecho!' : 'Una oportunidad para aprender'));
    $('feedback').append(make('p', `Respuesta: ${q.options[q.answer]}`), make('p', q.explanation), questionSources(q));
    $('feedback').hidden = false;
  }
}
$('blank').addEventListener('click', () => answer(null));
$('next').addEventListener('click', () => {
  if (++quiz.index >= quiz.items.length) finishQuiz();
  else renderQuestion();
});
$('finish').addEventListener('click', finishQuiz);
function finishQuiz() {
  const score = scoreQuestions(quiz.items, quiz.answers);
  $('quiz').hidden = true;
  const results = $('results');
  results.replaceChildren(make('p', 'CADA INTENTO CUENTA', 'eyebrow'), make('h3', 'Has dado otro paso.'), make('p', `${score.correct} aciertos · ${score.incorrect} errores · ${score.blank} en blanco, incluidas las preguntas no respondidas.`), make('p', 'Repasa las explicaciones y vuelve a intentarlo cuando quieras.', 'muted'));
  for (const q of quiz.items) {
    const details = make('details');
    const choice = quiz.answers[q.id];
    details.append(make('summary', `${choice == null ? 'En blanco' : choice === q.answer ? 'Correcta' : 'Para repasar'} · ${q.prompt}`));
    details.append(make('p', `Tu respuesta: ${choice == null ? 'En blanco' : q.options[choice]}`), make('p', `Respuesta propuesta: ${q.options[q.answer]}`), make('p', q.explanation), questionSources(q));
    results.append(details);
  }
  results.hidden = false;
  results.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderExercises() {
  const filter = $('exercise-filter').value;
  $('sequence-list').replaceChildren();
  $('case-list').replaceChildren();
  for (const exercise of sequences.filter(e => filter === 'all' || e.topic === filter)) {
    const card = make('article', null, 'card exercise-card');
    card.append(make('p', topicTitle(exercise.topic), 'eyebrow'), make('h4', exercise.title), make('p', 'Utiliza las flechas para ordenar los pasos.', 'muted'));
    const list = make('ol', null, 'sequence');
    let order = shuffle(exercise.steps);
    const draw = () => {
      list.replaceChildren();
      order.forEach((step, index) => {
        const row = make('li');
        row.append(make('span', step));
        const controls = make('span', null, 'move-controls');
        for (const [label, delta] of [['↑', -1], ['↓', 1]]) {
          const button = make('button', label, 'move');
          button.type = 'button';
          button.setAttribute('aria-label', `${delta < 0 ? 'Subir' : 'Bajar'}: ${step}`);
          button.disabled = index + delta < 0 || index + delta >= order.length;
          button.addEventListener('click', () => {
            [order[index], order[index + delta]] = [order[index + delta], order[index]];
            draw();
            list.children[index + delta].querySelectorAll('button')[delta < 0 ? 0 : 1].focus();
          });
          controls.append(button);
        }
        row.append(controls); list.append(row);
      });
    };
    draw(); card.append(list);
    const status = make('p', '', 'status');
    status.setAttribute('role', 'status');
    const check = make('button', 'Comprobar orden', 'button secondary');
    check.type = 'button';
    check.addEventListener('click', () => { status.textContent = order.every((step, index) => step === exercise.steps[index]) ? '¡Bien! Coincide con el orden orientativo.' : `Aún no coincide. Pista: ${exercise.hint}`; });
    const solution = make('details');
    solution.append(make('summary', 'Ver orden orientativo'));
    const correct = make('ol');
    exercise.steps.forEach(step => correct.append(make('li', step)));
    solution.append(correct);
    card.append(check, status, solution, referenceElements(exercise.topic)); $('sequence-list').append(card);
  }
  for (const exercise of cases.filter(e => filter === 'all' || e.topic === filter)) {
    const card = make('article', null, 'card exercise-card');
    card.append(make('p', topicTitle(exercise.topic), 'eyebrow'), make('h4', exercise.title), make('p', exercise.text), make('strong', exercise.prompt));
    const label = make('label', 'Tu propuesta (no se guarda)', 'case-answer');
    const textarea = make('textarea'); textarea.rows = 5; textarea.placeholder = 'Escribe tu razonamiento...';
    label.append(textarea); card.append(label);
    const details = make('details'); details.append(make('summary', 'Ver guía de reflexión'));
    const list = make('ul');
    exercise.guide.forEach(item => list.append(make('li', item)));
    details.append(list); card.append(details, referenceElements(exercise.topic)); $('case-list').append(card);
  }
  const privateExercise = $('private-exercise');
  privateExercise.replaceChildren();
  if (filter === 'all' || filter === 'supuesto-privado') {
    privateExercise.append(privateDocuments.some(doc => doc.group === 'supuesto') ? privateCaseCard(true) : privateCaseNotice());
  }
}
$('exercise-filter').addEventListener('change', renderExercises);

function renderLibrary() {
  const container = $('library');
  container.replaceChildren();
  const search = normalizeSearch($('search').value.trim());
  const matches = allTopics().filter(topic => {
    const item = personal.find(p => p.id === topic.id);
    return normalizeSearch(`${topic.title} ${topic.intro} ${item?.notes || ''}`).includes(search);
  });
  if (!matches.length) container.append(make('p', 'No se han encontrado temas con ese texto.', 'muted'));
  for (const topic of matches) {
    const item = personal.find(p => p.id === topic.id);
    const card = make('article', null, 'card library-card');
    card.append(make('p', topic.origin === 'propio' ? 'MATERIAL PROPIO' : topic.origin === 'tema oficial' ? 'TEMA OFICIAL' : 'BLOQUE PROPUESTO', 'eyebrow'), make('h3', topic.title), make('p', topic.intro));
    const count = allQuestions().filter(q => q.topic === topic.id).length;
    card.append(make('p', `${count} preguntas disponibles${count < 50 ? ' · aún no alcanza 50 preguntas' : ''}`, 'muted'));
    if (guides[topic.id]) {
      const details = make('details');
      details.append(make('summary', 'Abrir esquema de estudio'));
      for (const [heading, text] of guides[topic.id]) {
        details.append(make('h4', heading), make('p', text));
      }
      card.append(details);
      card.append(referenceElements(topic.id));
    }
    if (item?.notes) {
      const details = make('details');
      details.append(make('summary', 'Leer apuntes'), make('p', item.notes, 'notes'));
      card.append(details);
    }
    if (item) {
      const remove = make('button', 'Eliminar tema', 'button outline');
      remove.type = 'button';
      remove.addEventListener('click', () => {
        if (!confirm(`¿Eliminar «${item.title}» y sus preguntas de este navegador?`)) return;
        try { savePersonal(personal.filter(p => p.id !== item.id)); refreshAll(); $('import-status').textContent = 'Tema eliminado.'; }
        catch (error) { $('import-status').textContent = error.message; }
      });
      card.append(remove);
    }
    container.append(card);
  }
}
$('search').addEventListener('input', renderLibrary);
function refreshAll() { refreshFilters(); renderExercises(); renderLibrary(); }

$('import').addEventListener('click', async () => {
  const file = $('import-file').files[0];
  try {
    if (!file) throw new Error('Selecciona un archivo TXT o JSON.');
    if (file.size > 2_000_000) throw new Error('El archivo supera el límite de 2 MB.');
    const text = await file.text();
    let value;
    if (/\.json$/i.test(file.name)) {
      try { value = JSON.parse(text); } catch { throw new Error('El JSON no es válido.'); }
    } else if (/\.txt$/i.test(file.name)) {
      value = { title: $('import-title').value, notes: text };
    } else throw new Error('Solo se admiten archivos .txt o .json.');
    const item = { ...validateImport(value), id: `personal-${crypto.randomUUID()}` };
    savePersonal([...personal, item]);
    $('import-file').value = ''; $('import-title').value = '';
    $('import-status').textContent = `Añadido «${item.title}» con ${item.questions.length} preguntas.`;
    refreshAll();
  } catch (error) { $('import-status').textContent = error.message; }
});

for (const topic of topics) {
  const card = make('article', null, 'card');
  card.append(make('p', topic.origin === 'tema oficial' ? 'TEMA OFICIAL' : 'BLOQUE PROPUESTO', 'eyebrow'), make('h3', topic.title), make('p', topic.intro));
  for (const [heading, text] of guides[topic.id] || []) card.append(make('h4', heading), make('p', text));
  card.append(referenceElements(topic.id));
  $('study-list').append(card);
}

for (const [id, values] of [
  ['law-filter', legislation.map(law => law.area)],
  ['law-scope', legislation.flatMap(law => law.scope)],
  ['law-kind', legislation.map(law => law.kind)]
]) {
  for (const value of new Set(values)) {
    const option = make('option', value);
    option.value = value;
    $(id).append(option);
  }
}
function renderLaws() {
  $('law-list').replaceChildren();
  const matches = filterLaws(legislation, { area: $('law-filter').value, scope: $('law-scope').value, kind: $('law-kind').value, query: $('law-search').value });
  $('law-count').textContent = `${matches.length} fuentes encontradas.`;
  if (!matches.length) $('law-list').append(make('p', 'No hay resultados con esos filtros.', 'muted'));
  for (const law of matches) {
    const card = make('article', null, 'card source-list');
    const link = make('a', 'Abrir fuente oficial ↗');
    link.href = law.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
    card.append(make('p', `${law.area} · ${law.scope.join(' / ')} · ${law.kind}`, 'eyebrow'), make('h3', law.title), make('p', law.summary), make('p', `Para preparar la oposición: ${law.application}`), link);
    if (law.extra) {
      const extra = make('a', law.extra.text + ' ↗');
      extra.href = law.extra.url; extra.target = '_blank'; extra.rel = 'noopener noreferrer';
      card.append(make('p'), extra);
    }
    $('law-list').append(card);
  }
}
for (const id of ['law-filter', 'law-scope', 'law-kind']) $(id).addEventListener('change', renderLaws);
$('law-search').addEventListener('input', renderLaws);
renderLaws();

function renderCycles() {
  const matches = filterCycles(cycles, { query: $('cycle-search').value, grade: $('cycle-grade').value, course: $('cycle-course').value, attribution: $('cycle-attribution').value });
  $('cycle-list').replaceChildren();
  $('cycle-count').textContent = `${matches.length} títulos y ${matches.reduce((count, cycle) => count + cycle.modules.length, 0)} módulos encontrados.`;
  if (!matches.length) $('cycle-list').append(make('p', 'No se han encontrado ciclos con ese texto.', 'muted'));
  for (const cycle of matches) {
    const card = make('article', null, 'card source-list');
    card.append(make('p', cycle.grade, 'eyebrow'), make('h3', `${cycle.title} · ${cycle.code}`), make('p', cycle.note));
    if (cycle.warning) {
      const warning = make('div', null, 'notice');
      warning.append(make('strong', 'Advertencia de contraste. '), make('span', cycle.warning.text));
      for (const source of cycle.warning.sources || []) {
        const link = make('a', source.title + ' ↗');
        link.href = source.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
        const row = make('p'); row.append(link); warning.append(row);
      }
      card.append(warning);
    }
    const list = make('ul', null, 'cycle-modules');
    for (const module of cycle.modules) list.append(make('li', `${module.name} — ${module.course}`));
    card.append(make('strong', 'Módulos identificados para 590108 · Intervención Sociocomunitaria'), list);
    for (const source of cycle.sources) {
      const link = make('a', source.title + ' ↗');
      link.href = source.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
      const row = make('p'); row.append(link); card.append(row);
    }
    $('cycle-list').append(card);
  }
}
$('cycle-search').addEventListener('input', renderCycles);
for (const id of ['cycle-grade', 'cycle-course', 'cycle-attribution']) $(id).addEventListener('change', renderCycles);
renderCycles();

const stageSelect = $('stage-select');
const officialTopicSelect = $('official-topic-select');
let privateDocuments = [];
for (const entry of documentIndex) {
  if ([...$('index-document').options].some(option => option.value === entry.document)) continue;
  const option = make('option', entry.title);
  option.value = entry.document;
  $('index-document').append(option);
}
function renderDocumentIndex() {
  const entries = searchDocumentIndex(documentIndex, $('index-query').value, $('index-group').value, $('index-document').value);
  $('index-count').textContent = `${entries.length} apartados localizados.`;
  const results = $('index-results');
  results.replaceChildren();
  if (!entries.length) results.append(make('p', 'No hay apartados con esas palabras y filtros. Prueba otra búsqueda; el índice no es exhaustivo.', 'muted'));
  for (const entry of entries) {
    const card = make('article', null, 'card source-list');
    const pageText = entry.pages.length ? ` · ${entry.pages.length === 1 ? 'página' : 'páginas'} ${entry.pages.join(', ')}` : ' · documento completo, sin página';
    card.append(make('p', entry.group === 'tema' ? 'TEMA OFICIAL 46' : 'SUPUESTO PRÁCTICO', 'eyebrow'), make('h3', entry.section), make('p', `Fuente: ${entry.title}${pageText}`));
    const doc = privateDocuments.find(item => item.id === entry.document);
    if (doc) {
      if (entry.pages.length) {
        for (const page of entry.pages) {
          const row = make('p');
          const link = make('a', `Abrir documento original · página ${page} ↗`);
          link.href = `./material-privado/${doc.file}#page=${page}`;
          row.append(link); card.append(row);
        }
      } else {
        const row = make('p');
        const link = make('a', 'Abrir documento Word original ↗');
        link.href = `./material-privado/${doc.file}`;
        row.append(link); card.append(row);
        const preview = make('a', 'Ver texto extraído del Word ↗');
        preview.href = './material-privado/word-vista.html';
        const previewRow = make('p'); previewRow.append(preview); card.append(previewRow);
      }
    } else {
      card.append(make('p', 'Original no disponible en esta versión; consúltalo en la copia local.', 'muted'));
    }
    results.append(card);
  }
}
for (const id of ['index-query', 'index-group', 'index-document']) {
  $(id).addEventListener(id === 'index-query' ? 'input' : 'change', renderDocumentIndex);
}
function openDocumentIndex(group, document = 'all') {
  $('index-query').value = '';
  $('index-group').value = group;
  $('index-document').value = document;
  renderDocumentIndex();
  showPanel('indice');
  history.replaceState(null, '', '#indice');
  $('index-query').focus();
}
function indexButton(group, document = 'all') {
  const button = make('button', 'Buscar en el índice de contenidos', 'button secondary');
  button.type = 'button';
  button.addEventListener('click', () => openDocumentIndex(group, document));
  return button;
}
renderDocumentIndex();
for (const [index, topic] of officialTopics.entries()) {
  const label = topic.length > 100 ? `${topic.slice(0, 100).trimEnd()}…` : topic;
  const option = make('option', `Tema ${index + 1} · ${label}${index === 45 ? ' · 📄 apuntes privados' : ''}`);
  option.value = String(index);
  officialTopicSelect.append(option);
}
for (const stage of stages) {
  const option = make('option', stage.title);
  option.value = stage.id; stageSelect.append(option);
}
let promptIndex = 0;
let interval = null;
let deadline = null;
function showOfficialTopic() {
  const index = Number(officialTopicSelect.value);
  $('official-topic-text').textContent = `Tema ${index + 1}. ${officialTopics[index]}`;
  const docs = privateDocuments.filter(doc => doc.topic === index + 1);
  const container = $('topic-material');
  container.replaceChildren();
  if (!docs.length) {
    if (index + 1 === 46) {
      container.append(make('p', '📄 Tema 46: apuntes aportados en PDF, indexados en la copia local. El original y la búsqueda en su contenido no están disponibles en esta versión; no se ha publicado el archivo.', 'muted'));
      container.append(indexButton('tema', 'tema46'));
    } else {
      container.append(make('p', privateDocuments.length ? 'Sin apuntes privados indexados para este tema.' : 'No hay apuntes identificados en el catálogo público para este tema.', 'muted'));
    }
    return;
  }
  container.append(make('p', '📄 Apuntes privados indexados para este tema:', 'muted'));
  if (index + 1 === 46) container.append(indexButton('tema', 'tema46'));
  for (const doc of docs) {
    const row = make('p');
    const link = make('a', `Abrir fuente original: ${doc.title} ↗`);
    link.href = `./material-privado/${doc.file}`;
    row.append(link);
    container.append(row);
  }
  const review = make('a', 'Revisión y propuestas de mejora del tema 46 ↗');
  if (index + 1 === 46) {
    review.href = './material-privado/index.html#revision-tema-46';
    const row = make('p'); row.append(review); container.append(row);
  }
  const button = make('button', 'Buscar en los apuntes de este tema', 'button secondary');
  button.type = 'button';
  button.addEventListener('click', () => {
    $('private-topic').value = String(index + 1);
    renderPrivateSearch();
    $('private-query').focus();
    $('private-search-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  container.append(button);
}
function renderPrivateSearch() {
  const query = $('private-query').value;
  const container = $('private-results');
  container.replaceChildren();
  if (normalizeSearch(query.trim()).length < 2) {
    $('private-search-status').textContent = 'Escribe al menos dos caracteres.';
    return;
  }
  const results = searchPrivateDocuments(privateDocuments, query, $('private-topic').value);
  $('private-search-status').textContent = `${results.length} páginas o documentos coincidentes${results.length > 80 ? '; se muestran los primeros 80' : ''}.`;
  for (const result of results.slice(0, 80)) {
    const article = make('article');
    const isPdf = result.doc.file.endsWith('.pdf');
    const link = make('a', `Fuente: ${result.doc.title}${isPdf ? ` · página ${result.page}` : ' · documento completo'} ↗`);
    link.href = `./material-privado/${result.doc.file}${isPdf ? `#page=${result.page}` : ''}`;
    article.append(link, make('p', result.excerpt));
    if (result.doc.id === 'redaccion') {
      const preview = make('a', 'Ver texto extraído del Word ↗');
      preview.href = './material-privado/word-vista.html';
      article.append(preview);
    }
    container.append(article);
  }
}
function privateCaseCard(exercise) {
  const card = make('article', null, 'card exercise-card');
  card.append(make('p', 'SUPUESTO APORTADO · SOLO LOCAL', 'eyebrow'), make('h4', 'Violencia de género y acoso digital'));
  card.append(make('p', exercise
    ? 'Ejercicio original inspirado en el caso aportado, no un enunciado oficial: ante señales de violencia y acoso digital que afectan a menores de un centro, prepara una respuesta educativa y de protección.'
    : 'Caso práctico facilitado: archivos individuales indexados. El enunciado aportado termina antes de la instrucción de diseño que sí figura en las resoluciones; su procedencia y fecha no están verificadas como oficiales.'));
  if (exercise) {
    card.append(make('strong', 'Distingue actuaciones inmediatas de protección y comunicación, coordinación profesional, prevención de aula y evaluación. ¿Qué justificarías y qué evitarías?'));
    const label = make('label', 'Tu propuesta (no se guarda)', 'case-answer');
    const textarea = make('textarea'); textarea.rows = 5;
    label.append(textarea); card.append(label);
    const guide = make('details');
    guide.append(make('summary', 'Ver guía orientativa'));
    const list = make('ul');
    for (const text of ['Priorizar protección y comunicación según normativa y protocolo, sin exponer a las menores.', 'Separar la prevención grupal de la intervención ante hechos detectados; no plantear mediación entre víctima y agresor.', 'Concretar acciones, responsables, tiempos e indicadores proporcionados, con datos ficticios.']) list.append(make('li', text));
    guide.append(list); card.append(guide);
  }
  card.append(make('p', 'Fuentes del material aportado (el Word puede descargarse para abrirlo):', 'muted'));
  for (const doc of privateDocuments.filter(item => item.group === 'supuesto')) {
    const row = make('p');
    const link = make('a', `${doc.title} ↗`);
    link.href = `./material-privado/${doc.file}`;
    row.append(link); card.append(row);
    if (doc.id === 'redaccion') {
      const preview = make('a', 'Ver texto extraído del Word ↗');
      preview.href = './material-privado/word-vista.html';
      const previewRow = make('p'); previewRow.append(preview); card.append(previewRow);
    }
  }
  const review = make('a', 'Revisión, fuentes normativas y propuestas ↗');
  review.href = './material-privado/index.html#revision-supuesto';
  const row = make('p'); row.append(review); card.append(row);
  const law = make('a', 'LO 8/2021 · protección frente a la violencia ↗');
  law.href = 'https://www.boe.es/buscar/act.php?id=BOE-A-2021-9347';
  law.target = '_blank'; law.rel = 'noopener noreferrer';
  const lawRow = make('p'); lawRow.append(law); card.append(lawRow);
  card.append(indexButton('supuesto'));
  return card;
}
function privateCaseNotice() {
  const card = make('article', null, 'card exercise-card');
  card.append(make('p', '📄 MATERIAL APORTADO · CONSULTA LOCAL', 'eyebrow'),
    make('h4', 'Supuesto práctico · violencia de género y acoso digital'),
    make('p', 'Material organizado en cuatro archivos: enunciado en PDF, resolución en PDF, solución en PDF y redacción en Word. La copia local también incluye una revisión y un ejercicio inspirado en el caso.'),
    make('p', 'Los documentos y la búsqueda de texto completo no están publicados aquí. Puedes consultar el índice de conceptos; para abrir los originales usa la copia local.', 'muted'));
  card.append(indexButton('supuesto'));
  return card;
}
function renderPrivateStageCase() {
  const container = $('private-stage-case');
  container.replaceChildren();
  if (stageSelect.value === 'practico') container.append(privateDocuments.some(doc => doc.group === 'supuesto') ? privateCaseCard(false) : privateCaseNotice());
}
async function loadPrivateMaterial() {
  if (!['127.0.0.1', 'localhost'].includes(location.hostname)) return;
  const status = $('private-availability');
  try {
    const catalogResponse = await fetch('./material-privado/catalogo.json', { cache: 'no-store' });
    if (catalogResponse.status === 404) {
      status.textContent = 'No se ha encontrado el catálogo privado en esta copia local. Si acabas de actualizarla, reinicia el servidor local con npm start.';
      return;
    }
    if (!catalogResponse.ok) throw new Error(`Catálogo privado: HTTP ${catalogResponse.status}`);
    const indexResponse = await fetch('./material-privado/indice.js', { cache: 'no-store' });
    if (!indexResponse.ok) throw new Error(`Índice privado: HTTP ${indexResponse.status}`);
    const docs = parsePrivateIndex(await indexResponse.text(), await catalogResponse.json());
    if (!docs.length) throw new Error('El catálogo privado está vacío.');
    await Promise.all(docs.map(async doc => {
      const response = await fetch(`./material-privado/${doc.file}`, { method: 'HEAD', cache: 'no-store' });
      if (!response.ok) throw new Error(`No se puede abrir ${doc.title}: HTTP ${response.status}`);
    }));
    privateDocuments = docs;
    renderDocumentIndex();
    for (const topic of [...new Set(docs.map(doc => doc.topic).filter(number => number !== null))].sort((a, b) => a - b)) {
      const option = make('option', `Tema ${topic} · apuntes indexados`);
      option.value = String(topic);
      $('private-topic').append(option);
      if (topic !== 46) officialTopicSelect.options[topic - 1].textContent += ' · 📄 apuntes privados';
    }
    const link = make('a', 'Material privado local ↗', 'tab');
    link.href = './material-privado/index.html';
    document.querySelector('.tabs').append(link);
    status.textContent = `${docs.length} documentos privados indexados en este ordenador. 📄 en el selector indica un tema con apuntes indexados. Los supuestos también se buscan en «Todos los documentos».`;
    $('private-search-controls').hidden = false;
    showOfficialTopic();
    refreshFilters();
    renderExercises();
    renderPrivateStageCase();
  } catch (error) {
    status.textContent = `No se ha podido cargar el material privado: ${error.message}. Comprueba los archivos y reinicia el servidor local.`;
    console.error('Error al cargar material privado:', error);
  }
}
$('private-query').addEventListener('input', renderPrivateSearch);
$('private-topic').addEventListener('change', renderPrivateSearch);
function stopTimer() {
  if (interval !== null) clearInterval(interval);
  interval = null;
  deadline = null;
}
function showStage() {
  stopTimer();
  const stage = stages.find(item => item.id === stageSelect.value);
  $('stage-title').textContent = stage.title;
  $('stage-description').textContent = stage.description;
  $('stage-minutes').value = stage.minutes;
  $('stage-timer').textContent = '00:00';
  $('timer-status').textContent = 'El tiempo es orientativo y puede ajustarse.';
  $('stage-prompt').textContent = stage.prompts[promptIndex];
  $('stage-checklist').replaceChildren();
  for (const text of stage.checklist) {
    const label = make('label', null, 'check-item');
    const input = make('input'); input.type = 'checkbox';
    label.append(input, document.createTextNode(text));
    $('stage-checklist').append(label);
  }
  renderPrivateStageCase();
}
stageSelect.addEventListener('change', () => { promptIndex = 0; showStage(); });
officialTopicSelect.addEventListener('change', showOfficialTopic);
$('official-topic-next').addEventListener('click', () => {
  officialTopicSelect.selectedIndex = (officialTopicSelect.selectedIndex + 1) % officialTopics.length;
  showOfficialTopic();
});
$('stage-new').addEventListener('click', () => {
  const stage = stages.find(item => item.id === stageSelect.value);
  promptIndex = (promptIndex + 1) % stage.prompts.length;
  $('stage-prompt').textContent = stage.prompts[promptIndex];
});
function updateTimer() {
  const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  $('stage-timer').textContent = `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}`;
  if (remaining === 0) {
    stopTimer();
    $('timer-status').textContent = 'Tiempo terminado. Revisa tu trabajo con calma.';
  }
}
$('timer-start').addEventListener('click', () => {
  const minutes = Number($('stage-minutes').value);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 240) {
    $('timer-status').textContent = 'Introduce un número entero de minutos entre 1 y 240.';
    return;
  }
  stopTimer();
  deadline = Date.now() + minutes * 60_000;
  $('timer-status').textContent = 'Reloj en marcha. El borrador no se guarda al recargar.';
  updateTimer();
  interval = setInterval(updateTimer, 1000);
});
$('timer-stop').addEventListener('click', () => {
  stopTimer();
  $('timer-status').textContent = 'Reloj detenido. Al iniciarlo de nuevo empieza desde el tiempo indicado.';
});
showOfficialTopic();
showStage();
loadPrivateMaterial();
$('export').addEventListener('click', () => {
  if (!storageSafe) { $('backup-status').textContent = 'La biblioteca no se ha podido leer; no se puede exportar una copia fiable.'; return; }
  const blob = new Blob([JSON.stringify({ version: 1, topics: personal }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = make('a'); link.href = url; link.download = 'mis-temas-sociocomunitaria.json'; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  $('backup-status').textContent = 'Copia preparada. Guárdala en un lugar seguro.';
});
$('restore').addEventListener('change', async event => {
  try {
    const file = event.target.files[0];
    if (!file) return;
    if (file.size > 10_000_000) throw new Error('La copia supera el límite de 10 MB.');
    let data;
    try { data = JSON.parse(await file.text()); } catch { throw new Error('La copia no contiene JSON válido.'); }
    if (data?.version !== 1 || !Array.isArray(data.topics)) throw new Error('La copia no tiene el formato esperado.');
    const next = data.topics.map(item => {
      if (typeof item.id !== 'string' || !item.id.startsWith('personal-')) throw new Error('Un tema de la copia no tiene identificador válido.');
      return { ...validateImport(item), id: item.id };
    });
    if (new Set(next.map(item => item.id)).size !== next.length) throw new Error('La copia contiene identificadores duplicados.');
    if (!confirm('La restauración sustituirá todos los temas personales de este navegador. ¿Continuar?')) return;
    const wasSafe = storageSafe;
    storageSafe = true;
    try { savePersonal(next); } catch (error) { storageSafe = wasSafe; throw error; }
    $('import-status').textContent = '';
    $('backup-status').textContent = `Copia restaurada: ${next.length} temas.`;
    refreshAll();
  } catch (error) { $('backup-status').textContent = error.message; }
  finally { event.target.value = ''; }
});
refreshAll();
