'use strict';
// Ожидаемые ограничения заданы независимо от функции applyVehicle.
const assert=require('node:assert/strict');
const {cards,rows,readJSON,write}=require('./files');
const {createService}=require('./service');
const {applyVehicle}=require('./vehicle');
const vehicles=readJSON('data/vehicles.json');
function needsReview(v,id) {
  if(v.cylinders===3 && id==='P0304') return true;
  if(v.boost==='none' && (id==='P0299'||id==='P0234')) return true;
  return v.fuel==='petrol' && id==='P2002';
}

function verify(app) {
  const lines=['vehicle\tcode\texpected_card\tcode_field\tin_text\tguidance'];
  for(const v of vehicles) for(const {id} of cards) {
    const run=(text,field)=>applyVehicle(app.analyze(text,'service',field),v,text);
    const field=run('',id), inText=run(id,'');
    const expected=needsReview(v,id)?'review':'exact';
    assert.equal(field.mode,expected,v.id+' '+id);
    assert.deepEqual(inText,field);
    const hit=field.hits[0];
    if(expected==='review') {
      assert.equal(field.hits.length,0);
      assert.equal(field.blocked[0].id,id);
      assert.ok(field.blocked[0].why);
    } else {
      assert.equal(hit.card.id,id);
      if (v.fuel==='diesel') assert.doesNotMatch(hit.card.check+' '+hit.card.fix,/свеч|катуш|искр/i);
    }
    const guidance=!hit?'excluded':hit.limited?'reference':'conditional';
    lines.push([v.id,id,expected,field.mode,inText.mode,guidance].join('\t'));
  }
  return lines.join('\n')+'\n';
}
if(require.main===module) {
  const matrix=verify(createService(require('./engine'),cards,rows('train')));
  write('results/vehicles.tsv',matrix);
  console.log(vehicles.length+' версии × '+cards.length+' кода × 2 способа ввода. Проверки пройдены.');
}
module.exports={verify};
