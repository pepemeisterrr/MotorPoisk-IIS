'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {prepare,words,codes,trigrams,dot,vectorizer,jaccard} = require('./engine');
const {measure} = require('./evaluate');
const {rows,cards,readJSON,read} = require('./files');
const train = rows('train');
const engine = require('./service').createService(require('./engine'),cards,train);
const ask = (text,code='')=>engine.analyze(text,'service',code);
test('Пять разделов, 22 карточки, все ссылки на источники',()=>{
  assert.equal(new Set(cards.map(c=>c.id)).size,22);
  const names = new Set(cards.map(c=>c.category));
  assert.equal(names.size,5);
  for(const name of names)assert.equal(cards.filter(c=>c.category===name).length,name===cards[0].category?6:4);
  for(const c of cards)assert.ok(c.url.startsWith('https://wiki.ross-tech.com/wiki/index.php/') && c.url.includes(c.id) && c.check && c.fix);
});
test('Разбиение, уникальность и отсутствие явного кода в текстах',()=>{
  const keys = new Set(read('history/test-v1.tsv').trim().split(/\r?\n/).slice(1).map(l=>words(l.split('\t')[2]).join(' '))), ids = new Set();
  for(const [part,n,out] of [['train',6,0],['dev',2,10],['test',3,24]]) {
    const data=rows(part);
    assert.equal(data.length,22*n+out);
    for(const c of cards) assert.equal(data.filter(r=>r.card===c.id).length,n);
    assert.equal(data.filter(r=>r.card==='OUT').length,out);
    for(const r of data) {
      const k=words(r.text).join(' ');
      assert.ok(k && !keys.has(k) && !ids.has(r.id));
      assert.deepEqual(codes(r.text),[]);
      keys.add(k); ids.add(r.id);
    }
  }
});
test('Нормализация и тройки с границами',()=>{
  assert.deepEqual(words('  ЁЖ, ПО ЦИЛИНДРУ №2!'),['еж','цилиндру','2']);
  assert.deepEqual(trigrams(['газ']),['^га','газ','аз$']);
});
test('Косинус, неизвестное слово и Жаккар вручную',()=>{
  const {encode}=vectorizer([['бак'],['газ']]), x=encode(['бак']);
  assert.ok(Math.abs(dot(x,x)-1)<1e-10);
  assert.equal(dot(x,encode(['фыж'])),0);
  assert.equal(jaccard(new Set(['чек','мотор']),new Set(['чек','газ'])),1/3);
});
test('Все известные коды с латинской и русской буквой, удаление повторов',()=>{
  for (const c of cards) {
    for(const a of [ask(c.id.toLowerCase()+' / '+c.id.replace('P','Р')), ask('Жалоба',c.id)])
      assert.ok(a.exact && a.hits.length===1 && a.hits[0].card.id===c.id && a.category===c.category);
  }
});
test('Коды сканера имеют приоритет, конфликт виден',()=>{
  const a=ask('Второй цилиндр троит, Р0302','P0301, P0101 / P9999');
  assert.match(a.reason,/расходятся/);
  assert.match(a.reason,/P9999/);
  assert.match(a.reason,/другие коды/);
  assert.deepEqual(a.hits.map(h=>h.card.id),['P0301','P0101']);
  assert.equal(ask('P9999').mode,'unknown');
  assert.equal(ask('P03').mode,'invalid');
  assert.equal(ask('Троит','0302').mode,'invalid');
});
test('Отказ без основания и возврат к работе',()=>{
  for (const s of ['  ','!?','жжжжж','Давление в шинах низкое','Пропусков нет','Троит пятый цилиндр','Не тянет машина','Nissan мотор троит','Toyota P0301'])
    assert.equal(ask(s).hits.length,0,s);
  const a=ask('На холодную мотор троит');
  assert.equal(a.mode,'hint');
  assert.deepEqual(a.hits.map(h=>h.card.id),['P0300']);
  assert.match(a.reason,/цилиндре/);
});
test('Уточнение меняет выдачу для разных цилиндров и направлений давления',()=>{
  for(const [i,n] of ['первом','втором','третьем','четвёртом'].entries()) {
    for (const t of ['Пропуски в '+n+' цилиндре','На холодную мотор троит. Цилиндр '+(i+1)]) {
      const a=ask(t);
      assert.equal(a.hits[0].card.id,'P030'+(i+1));
      assert.ok(a.hits.every(h=>h.score>0 && h.example));
    }
  }
  const msg='Ошибка давления топлива в рампе';
  assert.equal(ask(msg).mode,'hint');
  for(const [dir,good,bad] of [['выше','P0088','P0087'],['ниже','P0087','P0088']]){
    const a=ask(msg+'. Давление '+dir+' заданного');
    assert.equal(a.hits[0].card.id,good);
    assert.ok(!a.hits.some(h=>h.card.id===bad));
  }
});
test('Ручной пример метрик с отказом, второй позицией и ошибкой OUT',()=>{
  const a=cards[0], pos={expected:a.id,label:a.category,predicted:a.category,ids:['other',a.id]};
  const r=measure([pos,{...pos,ids:[],predicted:'OUT'},{expected:'OUT',predicted:a.category,ids:[a.id]}]);
  assert.ok(Math.abs(r.macroF1-2/3/5)<1e-10);
  assert.deepEqual([r.correct,r.hit1,r.hit3,r.joint,r.missed,r.rejected],[1,0,1,1,1,0]);
});
test('Все сохранённые ответы совпадают с текущей реализацией',()=>{
  for(const part of ['dev','test']) {
    const lines=read('results/'+part+'.tsv').trimEnd().split(/\r?\n/).slice(1);
    const data=rows(part), summary=readJSON('results/'+part+'.json');
    assert.equal(lines.length,data.length*3);
    for(const m of ['base','model','service']) {
      const predictions=data.map(r=>{
        const a=engine.analyze(r.text,m);
        const ids=a.hits.map(h=>h.card.id);
        const label=cards.find(c=>c.id===r.card)?.category||'OUT';
        const predicted=a.category||'OUT';
        const l=lines.find(s=>s.startsWith(r.id+'\t'+m+'\t')).split('\t');
        assert.deepEqual(l.slice(2,7),[a.mode||(ids.length?'matches':'empty'),r.text,r.card,label,predicted]);
        assert.deepEqual(l.slice(7,10).filter(Boolean),ids);
        assert.equal(l[10],(a.top||0).toFixed(6));
        return {expected:r.card,label,predicted,ids};
      });
      assert.deepEqual(measure(predictions),summary[m]);
    }
  }
});
test('Страница обновлена, выборки настройки и проверки в неё не встроены',()=>{
  const html=read('START.html');
  for (const f of ['vehicles','engine-sources']) assert.ok(html.includes(JSON.stringify(readJSON('data/'+f+'.json'))));
  for(const f of ['engine.js','service.js','vehicle.js','catalog.js']) assert.ok(html.includes(read(f)));
  for(const r of [...rows('dev'),...rows('test')])assert.ok(!html.includes('"id":"'+r.id+'"'));
});

const {applyVehicle, handoff}=require('./vehicle');
const vehicles=readJSON('data/vehicles.json');
const [mpi,tsi,oct,diesel]=vehicles;
const lookupCars=require('./catalog').makeCatalog(vehicles);
const screen=(v,text,code='')=>applyVehicle(ask(text,code),v,text);
test('Все версии × 22 кода × два пути ввода совпадают с планом и таблицей',()=>{
  assert.equal(require('./check-vehicles').verify(engine),read('results/vehicles.tsv'));
  assert.deepEqual([mpi,tsi,oct,diesel].map(v=>[v.cylinders,v.fuel,v.boost]),[
    [3,'petrol','none'],[3,'petrol','turbo'],[4,'petrol','turbo'],[4,'diesel','turbo']
  ]);
});
test('Одинаковые жалобы без кода дают разные результаты после сверки двигателя',()=>{
  for(const [text,blocked,allowed,id] of [
    ['Пропуски в четвёртом цилиндре',tsi,oct,'P0304'],
    ['Давление наддува ниже нормы',mpi,tsi,'P0299'],
    ['Давление наддува выше нормы',mpi,tsi,'P0234'],
    ['Ошибка сажевого фильтра',oct,diesel,'P2002']
  ]) {
    const a=screen(blocked,text);
    assert.equal(a.mode,'review',text);
    assert.equal(a.hits.length,0);
    assert.equal(screen(allowed,text).hits[0].card.id,id);
  }
  assert.equal(screen(mpi,'Троит 4цил').mode,'review');
});
test('Смешанные коды и заметка не содержат исключённых инструкций',()=>{
  const text='Неровная работа мотора', codes='P0304 P0299 P0302 P9999';
  const a=screen(mpi,text,codes), note=handoff(a,mpi,text,codes);
  assert.deepEqual(a.blocked.map(b=>b.id),['P0304','P0299']);
  assert.deepEqual(a.hits.map(h=>h.card.id),['P0302']);
  for (const word of ['Polo','1.0 MPI','P0304','P9999','P0299','P0302','3 цилиндра',text]) assert.ok(note.includes(word));
  assert.doesNotMatch(note,/Сверить счётчик пропусков цилиндра № 4|патрубки|фактическое давление/);
});
test('Нет совета о катушках у дизеля и при неизвестном топливе, моторам не приписывается комплектация',()=>{
  const text='Троит второй цилиндр';
  for (const v of [diesel,{}, {manual:true,cylinders:4}]) for (const code of ['','P0302']) {
    const a=screen(v,text,code);
    if(v.fuel==='diesel' && !code){
      assert.equal(a.mode,'diesel');
      assert.deepEqual(a.hits,[]);
      assert.doesNotMatch(handoff(a,v,text,code),/искр|свеч|катуш|P030/i);
      continue;
    }
    assert.equal(a.hits[0].card.id,'P0302');
    assert.ok(a.hits[0].limited && !a.hits[0].card.fix);
    assert.doesNotMatch(handoff(a,v,text,code),/искр|свеч|катуш/i);
  }
  assert.match(screen(oct,text).hits[0].card.check,/катуш/);
  assert.equal(screen(oct,'Дизель троит','P0302').mode,'review');
  assert.equal(screen(tsi,'Octavia троит','P0302').mode,'review');
  assert.equal(screen(mpi,'Троит второй цилиндр','P0301').hits[0].card.fix,'');
  assert.equal(screen({},'','P0299').hits[0].limited,true);
  assert.match(screen(oct,'','P130A').hits[0].card.check,/ACT/);
});
test('Ручные параметры, границы числа цилиндров и повторное открытие другой версии',()=>{
  const v={manual:true,model:'Audi A6',cylinders:6,boost:'turbo',fuel:'diesel'};
  const a=screen(v,'Пропуски в шестом цилиндре');
  assert.equal(a.mode,'empty');
  assert.ok(a.coverage);
  assert.match(a.reason,/учебной базе/);
  assert.equal(screen(mpi,'Цилиндр 6').mode,'review');
  assert.equal(screen(v,'','P0304').hits.length,1);
  assert.equal(screen({...v,cylinders:3},'','P0304').hits.length,0);
  assert.equal(screen(oct,'','P0304').hits[0].card.fix,cards.find(c=>c.id==='P0304').fix);
});

test('Профили имеют разные идентификаторы, ссылки и однозначно находятся по полному названию',()=>{
  const sources=readJSON('data/engine-sources.json');
  assert.equal(vehicles.length,92);
  assert.equal(new Set(vehicles.map(v=>v.id)).size,vehicles.length);
  assert.equal(new Set(vehicles.map(v=>v.model.split(' ')[1])).size,20);
  assert.equal(vehicles.filter(v=>v.codes?.length).length,67);
  assert.equal(Object.keys(sources).length,29);
  for(const v of vehicles) {
    assert.ok([3,4,5,6,8].includes(v.cylinders));
    assert.ok(['petrol','diesel'].includes(v.fuel));
    assert.ok(['turbo','none'].includes(v.boost));
    assert.match(v.url,/^https:\/\//);
    for(const c of v.codes||[]) assert.match(sources[c],/^https:\/\//);
    assert.deepEqual(lookupCars(require('./vehicle').vehicleName(v)).rows,[v]);
  }
});
test('Поиск читает разные названия, объёмы и сокращения, показывает все версии с заданным кодом',()=>{
  const models=q=>lookupCars(q).rows.map(v=>v.model).sort();
  assert.deepEqual(models('Поло 110'),['Volkswagen Polo VI','Volkswagen Polo Лифтбек','Volkswagen Polo Седан']);
  assert.deepEqual(models('VW Polo 1.6 MPI 110 л. с.'),['Volkswagen Polo Лифтбек','Volkswagen Polo Седан']);
  assert.deepEqual(models('Октавия А7 1,8'),['Škoda Octavia III']);
  assert.deepEqual(models('Тигуан 2.0 дизель'),['Volkswagen Tiguan II']);
  assert.deepEqual(models('Туарег V8'),['Volkswagen Touareg III']);
  assert.deepEqual(models('Audi A6 C8 3.0'),['Audi A6 C8','Audi A6 C8']);
  assert.deepEqual(models('Ауди А6 С8 3,0 дизель'),['Audi A6 C8']);
  assert.equal(models('CWVA').length,9);
  for (const code of Object.keys(readJSON('data/engine-sources.json'))) {
    assert.deepEqual(lookupCars(code.toLowerCase()).rows,vehicles.filter(v=>v.codes?.includes(code)));
  }
});
test('Поиск допускает опечатку в модели, но сохраняет числа и коды',()=>{
  const near=lookupCars('Окатвия 1,8 л 180 л. с.');
  assert.ok(near.approx);
  assert.deepEqual(near.rows,lookupCars('SKODA OCTAVIA 1.8 TSI 180').rows);
  for(const q of ['CWVB','CZCB','Октавия A9','Тигуан 9,9','Поло 1,59 л','Ауди А9','Поло 111','P0302','Toyota','...']) {
    assert.deepEqual(lookupCars(q).rows,[],q);
  }
  assert.equal(screen(lookupCars('Тигуан 2.0 дизель').rows[0],'Пассат троит','P0301').mode,'review');
  assert.equal(screen(lookupCars('Поло CWVA').rows[0],'','P0087').hits[0].limited,true);
});

test('Пояснение использует рассчитанные оценки и не меняет ни одного ответа',()=>{
  for(const r of [...rows('dev'), ...rows('test')]) {
    const trace={};
    const a=engine.analyze(r.text,'service','',trace);
    assert.deepEqual(a,ask(r.text));
    assert.equal(trace.used,!!a.hits.length);
    if(!trace.used) continue;
    assert.equal(trace.classes.length,5);
    assert.equal(trace.classes[0].category,a.category);
    assert.equal(trace.best,a.hits[0].card.id);
    assert.equal(trace.similarity,a.hits[0].score);
    assert.ok(trace.active>0 && trace.active<=trace.size);
    assert.ok(a.hits.every(h=>h.score>=trace.minScore));
  }
  for(const code of ['P0302','P9999','P03']) {
    const trace={};
    engine.analyze('Троит второй цилиндр','service',code,trace);
    assert.equal(trace.used,false);
    assert.equal(trace.classes,undefined);
  }
});

test('Без автомобиля все коды дают расшифровку и направление проверки по обоим путям ввода',()=>{
  for (const c of cards) {
    const direct=screen({},'',c.id);
    assert.deepEqual(direct,screen({},c.id));
    const hit=direct.hits[0];
    assert.equal(hit.card.title,c.title);
    assert.ok(hit.card.check.length>30);
    assert.doesNotMatch(hit.card.check,/пока доступна|выберите автомобиль|свеч|катуш/i);
    assert.ok(handoff(direct,{},'',c.id).includes(hit.card.check));
  }
  for(const a of [screen({},'Пропуски во втором цилиндре'),screen({},'Мотор троит','P0302')]){
    assert.match(a.hits[0].card.check,/цилиндра № 2/);
    assert.match(a.hits[0].card.check,/компресси/);
  }
  assert.match(screen({},'','P0118').hits[0].card.check,/разъём/);
  assert.match(screen({},'','P0299').hits[0].card.check,/давление/);
});
test('Предупреждение о противоречии не зависит от текста интерфейса',()=>{
  for(const [text,code] of [['Давление наддува ниже нормы','P0234'],['Передув турбины','P0299'],
      ['Низкое давление в рампе','P0088'],['Высокое давление топлива','P0087'],
      ['Код P03','P0302'],['Троит второй цилиндр','P0301']]){
    const raw=ask(text,code);
    assert.ok(raw.conflict,text);
    const h=applyVehicle({...raw,reason:'Сверьте данные'},oct,text).hits[0];
    assert.ok(h.limited && !h.card.fix);
  }
  for(const [text,code] of [['Давление наддува ниже нормы','P0299'],['Низкое давление топлива','P0087 P9999'],
      ['Низкое давление топлива','P0234'],['Мотор троит','P0302']])
    assert.ok(screen(oct,text,code).hits[0].card.fix);
});

test('Дизель без кода сохраняет симптом, с кодом даёт только справку',()=>{
  const diesels=vehicles.filter(v=>v.fuel==='diesel');
  assert.equal(diesels.length,16);
  for(const v of diesels){
    for(const text of ['На холодную мотор троит','Троит второй цилиндр','На холодную мотор троит. Цилиндр 2']){
      const a=screen(v,text);
      assert.equal(a.mode,'diesel',v.id);
      assert.equal(a.hits.length,0);
      assert.match(a.check,/подачу топлива/);
      if(text.includes('холодную')) assert.match(a.check,/подогрева/);
      assert.doesNotMatch(handoff(a,v,text,''),/P030|катуш|искр|свеч/i);
    }
    for(const id of ['P0300','P0301','P0302','P0303','P0304','P130A']){
      const a=screen(v,'',id);
      assert.deepEqual(a,screen(v,id));
      assert.ok(a.dieselCode && a.hits[0].limited && !a.hits[0].card.fix);
      assert.equal(a.hits[0].card.id,id);
      assert.match(a.hits[0].card.check,/блока управления/);
    }
    assert.equal(screen(v,'','P0266').mode,'unknown');
    assert.equal(screen(v,'Мотор не троит').mode,'empty');
    assert.equal(screen(v,'Забился сажевый фильтр').hits[0].card.id,'P2002');
  }
});
test('Упоминание дизеля в жалобе или ручном вводе ограничивает подсказки без подмены параметров',()=>{
  for (const [v,text] of [[{},'Дизель троит'],[{},'2.0 TDI троит'],[{},'ТДИ троит'],
    [{manual:true,model:'Audi A6 TDI'},'На холодную мотор троит'],[{manual:true,fuel:'diesel'},'Троит второй цилиндр']]) {
    const before={...v};
    assert.equal(screen(v,text).mode,'diesel');
    const a=screen(v,text,'P0302');
    assert.ok(a.dieselCode && a.hits[0].limited);
    assert.doesNotMatch(handoff(a,v,text,'P0302'),/искр|катуш|свеч/i);
    assert.deepEqual(v,before);
  }
  assert.equal(screen(oct,'Дизель троит').mode,'review');
  assert.equal(screen(diesel,'Троит второй цилиндр','P0301').conflict,true);
  assert.equal(screen({...diesel,cylinders:3},'','P0304').mode,'review');
  assert.equal(screen({manual:true,fuel:'diesel',cylinders:3},'Троит четвёртый цилиндр').mode,'review');
  assert.match(screen(oct,'На холодную мотор троит. Цилиндр 2').hits[0].card.check,/катуш/);
});
