'use strict';
// Один движок для показа и оценки. В браузере не нужен сервер.
const stop = new Set('и в во а на у из за к по то что не с со для под при от о до как это или но я'.split(' '));

function words(text) {
  return (text.toLowerCase().replaceAll('ё', 'е').match(/[а-яa-z0-9]+/g) || [])
    .filter(w => !stop.has(w));
}

function codes(text) {
  const tokens = text.toUpperCase().replaceAll('Р', 'P').match(/[А-ЯЁA-Z0-9]+/g) || [];
  return [...new Set(tokens.filter(t => /^[PBCU][0-9A-F]{4}$/.test(t)))];
}

function trigrams(tokens) {
  const parts = [];
  for (const word of tokens) {
    const w = '^' + word + '$';
    for (let i = 0; i + 3 <= w.length; i++) parts.push(w.slice(i, i + 3));
  }
  return parts;
}

// Словарь и частоты документов вычисляются только по обучающим текстам.
function vectorizer(documents) {
  const vocab = new Map(), df = [];
  for (const tokens of documents) {
    for (const g of new Set(trigrams(tokens))) {
      if (!vocab.has(g)) vocab.set(g, df.push(0) - 1);
      df[vocab.get(g)]++;
    }
  }
  const idf = df.map(n => 1 + Math.log((1 + documents.length) / (1 + n)));
  function encode(tokens) {
    const x = new Map();
    for (const g of trigrams(tokens)) {
      const i = vocab.get(g);
      if (i !== undefined) x.set(i, (x.get(i) || 0) + idf[i]);
    }
    const length = Math.sqrt([...x.values()].reduce((sum, v) => sum + v*v, 0));
    for (const [i, v] of x) x.set(i, v / length);
    return x;
  }
  return {encode, size: vocab.size};
}

function dot(x, y) {
  let total = 0;
  for (const [i, value] of x) total += value * (y.get(i) || 0);
  return total; // косинус для векторов единичной длины
}

function jaccard(a, b) {
  let shared = 0;
  for (const w of a) if (b.has(w)) shared++;
  return shared / (a.size + b.size - shared || 1);
}

// В каждом классе своя строка весов. Последний элемент — свободный член.
function logistic(X, labels, size) {
  const classes = [...new Set(labels)].sort();
  const weights = classes.map(() => new Float64Array(size + 1));
  const grad = weights.map(row => new Float64Array(row.length));
  function scores(x) {
    return weights.map(row => {
      let z = row[size];
      for (const [i, value] of x) z += row[i] * value;
      return z;
    });
  }
  for (let step = 0; step < 300; step++) {
    for (const row of grad) row.fill(0);
    X.forEach((x, n) => {
      const z = scores(x), max = Math.max(...z);
      const exp = z.map(v => Math.exp(v - max));
      const total = exp.reduce((a,b) => a+b);
      classes.forEach((name, k) => {
        const error = exp[k] / total - Number(labels[n] === name);
        grad[k][size] += error;
        for (const [i, value] of x) grad[k][i] += error * value;
      });
    });
    weights.forEach((row, k) => {
      for (let i = 0; i <= size; i++) {
        const penalty = i === size ? 0 : 0.001 * row[i];
        row[i] -= 2 * (grad[k][i] / X.length + penalty);
      }
    });
  }
  return (x, trace) => {
    const z = scores(x);
    // В подсказку попадают те же оценки, по которым выбирается раздел.
    if (trace) trace.classes=classes.map((category,i)=>({category,score:z[i]}))
      .sort((a,b)=>b.score-a.score);
    return classes[z.indexOf(Math.max(...z))];
  };
}

function prepare(cards, train, tokenize = words) {
  const byId = new Map(cards.map(c => [c.id, c]));
  const tokens = train.map(r => tokenize(r.text));
  const sets = tokens.map(t => new Set(t));
  const {encode, size} = vectorizer(tokens);
  const vectors = tokens.map(encode);
  const predict = logistic(vectors, train.map(r => byId.get(r.card).category), size);

  function rank(text, method, trace) {
    const terms = tokenize(text);
    const query = new Set(terms), x = encode(terms);
    if (trace) Object.assign(trace,{active:x.size,size});
    const best = new Map();
    train.forEach((r, i) => {
      const score = method === 'base' ? jaccard(query, sets[i]) : dot(x, vectors[i]);
      const old = best.get(r.card);
      if (score > 0 && (!old || score > old.score))
        best.set(r.card, {card:byId.get(r.card), example:r.text, score});
    });
    const hits = [...best.values()].sort((a,b) =>
      b.score - a.score || (a.card.id < b.card.id ? -1 : 1));
    return {hits, category:method === 'base' ? hits[0]?.card.category : predict(x, trace)};
  }
  function analyze(text, method, threshold) {
    const dtc = codes(text);
    if (dtc.length > 1) return {reason:'multiple', hits:[]};
    if (dtc.length === 1) {
      const card = byId.get(dtc[0]);
      if (!card) return {reason:'unknown', hits:[]};
      return {exact:true, category:card.category, hits:[{card}]};
    }
    const ranked = rank(text, method);
    const hits = ranked.hits.slice(0,3);
    const top = hits[0]?.score || 0;
    if (!top || top < threshold)
      return {reason:words(text).length ? 'weak' : 'empty', hits:[], top};
    return {hits, top, category:ranked.category};
  }
  return {analyze, rank, size};
}

if (typeof module !== 'undefined') module.exports = {prepare, words, codes, trigrams, vectorizer, dot, jaccard};
