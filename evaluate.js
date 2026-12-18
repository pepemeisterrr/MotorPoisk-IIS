'use strict';
const lib = require('./engine');
const {createService} = require('./service');
const {cards,rows,write} = require('./files');
const classes = [...new Set(cards.map(c => c.category))];
const labels = new Map(cards.map(c => [c.id,c.category]));
const methods = ['base','model','service'];

function measure(predictions) {
  const main = predictions.filter(p => p.expected !== 'OUT');
  const other = predictions.filter(p => p.expected === 'OUT');
  const matrix = {};
  const f1 = classes.map(c => {
    const actual = main.filter(p => p.label === c);
    matrix[c] = Object.fromEntries([...classes,'OUT'].map(k =>
      [k, actual.filter(p => p.predicted === k).length]));
    const count = main.filter(p => p.predicted === c).length;
    return 2 * matrix[c][c] / (actual.length + count || 1);
  });
  const correct = p => p.label === p.predicted;
  const found = p => p.ids.includes(p.expected);
  return {n:main.length, correct:main.filter(correct).length,
    macroF1:f1.reduce((a,b)=>a+b)/classes.length,
    hit1:main.filter(p=>p.expected === p.ids[0]).length,
    hit3:main.filter(found).length, joint:main.filter(p=>correct(p)&&found(p)).length,
    missed:main.filter(p=>p.predicted === 'OUT').length,
    out:other.length, rejected:other.filter(p=>p.predicted === 'OUT').length,
    matrix, f1:Object.fromEntries(classes.map((c,i)=>[c,f1[i]]))};
}

function run(part) {
  const engine = createService(lib,cards,rows('train'));
  const data = rows(part);
  const summary = {features:engine.features};
  const table = ['id\tmethod\tmode\ttext\texpected\tlabel\tpredicted\trank1\trank2\trank3\tscore\tcorrect\thit1\thit3'];
  for (const method of methods) {
    const predictions = data.map(r => {
      const a = engine.analyze(r.text,method);
      const ids = a.hits.map(h => h.card.id);
      const label = labels.get(r.card) || 'OUT', predicted = a.category || 'OUT';
      const flags = label === 'OUT' ? ['','',''] :
        [+ (label===predicted), + (r.card===ids[0]), + ids.includes(r.card)];
      table.push([r.id,method,a.mode || (a.hits.length?'matches':'empty'),r.text,r.card,label,predicted,ids[0],ids[1],ids[2],
        (a.top || 0).toFixed(6),...flags].join('\t'));
      return {expected:r.card,label,predicted,ids};
    });
    summary[method] = measure(predictions);
  }
  write('results/'+part+'.tsv',table.join('\n')+'\n');
  write('results/'+part+'.json',summary);
  console.log(JSON.stringify(summary,null,2));
}
if (require.main === module) {
  const part = process.argv[2];
  if (!['dev','test'].includes(part)) throw Error('Укажите dev или test');
  run(part);
}
module.exports = {measure};
