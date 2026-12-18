'use strict';
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8');
const readJSON = file => JSON.parse(read(file));
function rows(part) {
  return read('data/' + part + '.tsv').trim().split(/\r?\n/).slice(1).map(line => {
    const [id,card,text] = line.split('\t');
    return {id,card,text};
  });
}
function write(file, value) {
  const dest = path.join(__dirname, file);
  fs.mkdirSync(path.dirname(dest), {recursive:true});
  fs.writeFileSync(dest, typeof value === 'string' ? value : JSON.stringify(value,null,2)+'\n');
}
module.exports = {read,readJSON,write,rows,cards:readJSON('data/cards.json')};
