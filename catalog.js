'use strict';
// Ввод мастера сравнивается с полями каталога. Это отдельный поиск, без обучения.
const modelNames = {
  polo:'поло', golf:'гольф', jetta:'джетта джета', passat:'пассат пасат', tiguan:'тигуан',
  touareg:'туарег туарэг', octavia:'октавия октавиа', rapid:'рапид', fabia:'фабия фабиа',
  karoq:'карок', kodiaq:'кодиак кодьяк кодияк', superb:'суперб', yeti:'йети ети',
  leon:'леон', a3:'а3', a4:'а4', a6:'а6', q3:'ку3 кью3', q5:'ку5 кью5', rs:'рс rs3 рс3'
};
const makes={volkswagen:'фольксваген фольцваген vw фв фольц',skoda:'шкода',audi:'ауди',seat:'сеат'};
const synonyms = {
  тси:'tsi', тфси:'tfsi', тди:'tdi', мпи:'mpi',
  'а7':'a7','а8':'a8','а6':'a6','а4':'a4','а3':'a3','б8':'b8','в8':'b8',
  'б9':'b9','в9':'b9','с8':'c8','кю5':'q5','кю3':'q3','ку5':'q5','ку3':'q3',
  'sedan':'седан',liftback:'лифтбек',атмосферник:'атмо',атмосферный:'атмо',
  бензиновый:'бензин',дизельный:'дизель',турбина:'турбо'
};
function catalogWords(query) {
  const clean=query.toLowerCase().replaceAll('š','s').replaceAll('ё','е')
    .replace(/(\d),(\d)/g,'$1.$2').replace(/л\.?\s*с\.?|hp\b|ps\b/g,' ')
    .replace(/(\d+(?:\.\d+)?)\s*(?:л|литр[а-я]*)(?=\s|\.|$)/g,(_,n)=>(n.includes('.')?n:n+'.0')+' ')
    .replace(/(\d)(?=tfsi|tsi|tdi|mpi|тси|тфси|тди|мпи)/g,'$1 ')
    .replace(/\b(tsi|tfsi|tdi|mpi)(?=\d)/g,'$1 ')
    .replace(/(поло|гольф|октавия|тигуан|пассат|golf|octavia|passat|polo|tiguan)(?=\d)/g,'$1 ')
    .replace(/(?:^|\s)(?:ваг|vag)(?=\s|$)/g,' ')
    .replace(/без наддува/g,'атмо').replace(/(\d+)\s*цилиндр[а-я]*/g,'цил$1');
  return (clean.match(/[а-яa-z0-9]+(?:\.\d+)?/g)||[]).map(t=>Object.hasOwn(synonyms,t)?synonyms[t]:t);
}
function catalogEntry(v) {
  const [make,model,gen]=catalogWords(v.model);
  const names=[model,...modelNames[model].split(' ')];
  const terms=[make,...makes[make].split(' '),...names,...catalogWords(v.model),...catalogWords(v.engine),
    String(v.hp),v.fuel==='diesel'?'дизель':'бензин',v.boost==='turbo'?'турбо':'атмо','цил'+v.cylinders,
    ...(v.codes||[]).map(c=>c.toLowerCase())];
  const generation=['','i','ii','iii','iv','v','vi','vii'].indexOf(gen);
  if(generation>0) terms.push(String(generation),'mk'+generation);
  if(model==='octavia') terms.push(gen==='iii'?'a7':'a8');
  if(model==='leon') terms.push('5f');
  if(model==='superb') terms.push('b8');
  if(model==='polo' && gen==='vi') terms.push('хэтчбек','хетчбек');
  return {v,terms,names};
}
// Только явно упомянутые марки и модели. По словам клиента версия не выбирается.
function differentVehicle(text,v) {
  const [make,model]=catalogWords(v.model);
  const words=catalogWords(text);
  const other=(dict,current)=>Object.entries(dict).some(([key,aliases])=>
    key!==current && [key,...aliases.split(' ')].some(word=>words.includes(word)));
  return other(makes,make) || other(modelNames,model);
}
// Одна вставка, удаление, замена или перестановка соседних букв только в названии модели.
function closeModel(a,b) {
  if(a.length<5 || b.length<5 || Math.abs(a.length-b.length)>1 || /\d/.test(a+b)) return false;
  let i=0;
  while(i<a.length && a[i]===b[i]) i++;
  if(a.length!==b.length) return a.slice(i+Number(a.length>b.length))===b.slice(i+Number(b.length>a.length));
  return a.slice(i+1)===b.slice(i+1) ||
    (a[i]===b[i+1] && a[i+1]===b[i] && a.slice(i+2)===b.slice(i+2));
}
function makeCatalog(vehicles) {
  const entries=vehicles.map(catalogEntry);
  return query=>{
    const tokens=catalogWords(query);
    if(query.trim()&&!tokens.length) return {rows:[],approx:false};
    const matches=({terms},word)=>terms.includes(word) ||
      (!/\d/.test(word) && word.length>=2 && terms.some(t=>t.startsWith(word)));
    const direct=entries.filter(e=>tokens.every(t=>matches(e,t)));
    if(direct.length) return {rows:direct.map(e=>e.v),approx:false};
    const near=entries.filter(e=>tokens.every(t=>matches(e,t)||e.names.some(name=>closeModel(t,name))));
    return {rows:near.map(e=>e.v),approx:near.length>0};
  };
}
if(typeof module!=='undefined') module.exports={makeCatalog,catalogWords,differentVehicle};
