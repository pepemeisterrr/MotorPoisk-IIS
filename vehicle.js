'use strict';

const otherVehicle = typeof module!=='undefined' ? require('./catalog').differentVehicle : differentVehicle;

// Проверяем уже найденные карточки. Обучение и ранжирование не зависят от автомобиля.
function vehicleName(v) {
  if (v.id && v.engine) return v.model+' · '+v.engine+' · '+v.hp+' л. с.';
  return v.model || (v.manual ? 'Другая версия VAG' : 'Автомобиль не указан');
}
function vehicleSpecs(v) {
  const fuel = {petrol:'Бензин',diesel:'Дизель'}[v.fuel] || 'Топливо не указано';
  const cylinders = v.cylinders ? v.cylinders+(v.cylinders<=4?' цилиндра':' цилиндров') : 'Число цилиндров неизвестно';
  const boost = {turbo:'Турбонаддув',none:'Без наддува'}[v.boost] || 'Наддув не уточнён';
  return [fuel, cylinders, boost].join(' · ');
}

// Упоминание дизеля ограничивает советы, но не заполняет анкету автомобиля.
function mentionsDiesel(s) {
  return /дизел|соляр|tdi\b|diesel|тди(?:[^а-я]|$)/i.test(s);
}

// Проверяем только явные расхождения. Слова из жалобы не заполняют анкету.
function vehicleConflict(text,v,exact=false) {
  const s = ((v.manual?v.model||'':'')+' '+text).toLowerCase().replaceAll('ё','е');
  if (v.id && otherVehicle(s,v)) {
    return 'В описании указана другая модель. Сверьте автомобиль в форме и жалобу.';
  }
  if ((v.fuel==='petrol' && mentionsDiesel(s)) ||
      (v.fuel==='diesel' && /бензинов|\b(?:tsi|tfsi|mpi)\b/.test(s)))
    return 'Тип топлива в описании расходится с выбранным. Уточните двигатель.';
  if ((v.boost==='turbo' && /атмосферн|без (?:турбины|наддува)/.test(s)) ||
      (v.boost==='none' && /\b(?:tsi|tdi|tfsi)\b|турбирован/.test(s)))
    return 'Сведения о наддуве расходятся. Сверьте версию двигателя.';
  const count = s.match(/(?:^|[^\d])([3-8])(?:[- ]?х)?[- ]?цилиндр(?:ов|овый|овая|овом|ного|ный|ном|ных|ную)(?:[^а-я]|$)/);
  if (count && v.cylinders && +count[1]!==v.cylinders)
    return 'Число цилиндров в описании отличается от выбранного. Сверьте данные автомобиля.';
  if (!exact && v.cylinders) {
    const n=s.match(/(?:^|[^0-9])([3-8])(?:[- ]?[йм])? *цил(?:\.|индр(?:е|у)?(?:[^а-я]|$)|[^а-я]|$)|цил(?:индр[аеу]?)? *[№#.]? *([3-8])(?!\d)/);
    if (n && +(n[1]||n[2])>v.cylinders)
      return 'Указан цилиндр № '+(n[1]||n[2])+', а у выбранного мотора их '+v.cylinders+'. Уточните номер.';
    if (/(?:^| )\d+ цилиндра(?: |$)/.test(s))
      return 'Уточните, речь о числе цилиндров или о номере одного из них. Для номера напишите «цилиндр 2».';
  }
  return '';
}

function exclusion(id,v) {
  if (/^P030[1-4]$/.test(id) && v.cylinders && Number(id[4])>v.cylinders)
    return 'В этом двигателе '+v.cylinders+' цилиндра. Цилиндра № '+id[4]+' нет.';
  if (['P0299','P0234'].includes(id) && v.boost==='none')
    return 'Код относится к наддуву. У выбранного двигателя наддува нет.';
  if (id==='P2002' && v.fuel==='petrol')
    return 'В базе есть только пример для дизельного фильтра DPF. Он не подходит выбранному бензиновому мотору.';
  return '';
}

const combustionCode=id=>/^P030[0-4]$/.test(id) || id==='P130A';

function dieselGuidance(text) {
  const cold=/холодн|утром|после ночи|мороз|первом запуске/i.test(text);
  return 'Уточните, как меняется работа двигателя после прогрева. Попросите диагноста проверить равномерность работы цилиндров и подачу топлива.'+
    (cold?' При холодном запуске стоит также проверить систему предпускового подогрева.':'');
}

// Возвращаем новую карточку. Исходные данные общие для всех профилей и не меняются.
function adaptHit(hit,v,diesel,text) {
  const c={...hit.card};
  const id=c.id;
  const limit=message=>({...hit,example:'',card:{...c,check:message,fix:''},limited:true});
  if (combustionCode(id)) {
    if (diesel) {
      const verify='Сверьте код и его описание с отчётом сканера для конкретного блока управления. ';
      return limit(verify+(id==='P130A'?'Уточните сопутствующие ошибки и условия отключения цилиндра.':dieselGuidance(text)));
    }
    if (!v.fuel || (id!=='P130A' && id!=='P0300' && !v.cylinders)) {
      if (id==='P130A') return limit(c.check+' Сверьте значение кода для этого блока управления.');
      if (id==='P0300') return limit('Сравните счётчики пропусков по цилиндрам. Запишите, когда мотор работает неровно и есть ли другие коды.');
      return limit('Сверьте счётчик пропусков цилиндра № '+id[4]+' с остальными. Запишите, когда растёт счётчик. Если пропуски повторяются, попросите диагноста проверить подачу топлива и компрессию в этом цилиндре.');
    }
    if (id==='P130A' && v.id==='octavia-tsi')
      return limit('На этом моторе есть штатное отключение цилиндров ACT. Уточните, действительно ли сканер зарегистрировал ошибку P130A. Само переключение режима ACT не доказывает неисправность.');
  }
  if (['P0299','P0234'].includes(id)) {
    if (!v.boost) return limit('Уточните, есть ли наддув. На двигателе с наддувом сравните фактическое давление с заданным. Запишите, при какой нагрузке они расходятся.');
    c.check='Сверить заданное и фактическое давление. Конструкцию системы наддува и порядок проверки уточнить по документации двигателя.';
    c.fix='Только после подтверждения утечки или сбоя управления устранить выявленный дефект и повторить проверку.';
  }
  if (id==='P2002') {
    if (!v.fuel) return limit('Уточните, установлен ли на машине дизельный фильтр DPF. Если да, попросите диагноста проверить показания датчика давления и состояние фильтра.');
    c.check='Сначала подтвердить наличие DPF и значение кода для данной версии. '+c.check;
  }
  if (id==='P0171' && v.fuel!=='petrol')
    return limit(v.fuel==='diesel' ? 'Пример относится к бензиновому мотору. Сверьте описание кода с документацией дизельного двигателя.' :
      'Уточните тип топлива. Для бензинового двигателя стоит проверить герметичность впуска и топливные коррекции.');
  if (['P0087','P0088','P0191','P2293'].includes(id) && v.engine?.includes('MPI'))
    return limit('Для этой версии MPI нужно отдельно подтвердить состав топливной системы и значение кода. Схему другого двигателя переносить нельзя.');
  if (['P0087','P0088','P0191','P2293'].includes(id) && !v.id)
    return limit('Сверьте тип топливной системы. Если она поддерживает измерение давления в рампе, сравните показания с заданными для этого двигателя. '+(id==='P0191'?'Проверьте сигнал и разъём датчика.':'Запишите отклонение и условия его появления.'));
  const example=hit.example||'';
  if ((v.fuel==='diesel' && /бензин|искр|свеч|катуш/i.test(example)) ||
      (v.fuel==='petrol' && /дизел|соляр/i.test(example)))
    return {...hit,example:'',card:c};
  return {...hit,card:c};
}

function applyVehicle(raw,v={},text='') {
  if (['outside','invalid'].includes(raw.mode)) return raw;
  const conflict=vehicleConflict(text,v,raw.exact);
  const diesel=v.fuel==='diesel' || (!v.fuel && mentionsDiesel((v.manual?v.model||'':'')+' '+text));
  // Для дизеля оставляем симптом. Номер из справочника показываем только по прямому вводу.
  if (!conflict && diesel && !raw.exact && raw.hits.some(h=>combustionCode(h.card.id)) &&
      !raw.hits.some(h=>exclusion(h.card.id,v))) {
    return {mode:'diesel',category:raw.category,hits:[],
      reason:'Дизель может работать с перебоями. Топливо воспламеняется от сжатия. По одной жалобе нельзя определить код ошибки.',
      check:dieselGuidance(text)};
  }
  const blocked=[], hits=[];
  for(const h of raw.hits) {
    const why=exclusion(h.card.id,v);
    if(why) blocked.push({id:h.card.id,why});
    else if (!conflict) {
      const shown=adaptHit(h,v,diesel,text);
      if (raw.exact && raw.conflict) {
        shown.limited=true;
        shown.card.check='Сверьте жалобу с отчётом сканера. Пока данные расходятся, выбирать исправление рано.';
        shown.card.fix='';
      }
      hits.push(shown);
    }
  }
  if (conflict || (blocked.length && !hits.length))
    return {hits:[],blocked,mode:'review',reason:[blocked.length?'':conflict,raw.exact?raw.reason:''].filter(Boolean).join(' '),exact:raw.exact};
  if (!hits.length && v.cylinders && raw.mode==='empty' && raw.reason.includes('номера 1–4'))
    return {...raw,coverage:true,reason:'В выбранном двигателе '+v.cylinders+' '+(v.cylinders<5?'цилиндра':'цилиндров')+
      '. В учебной базе есть отдельные карточки только для № 1–4.'};
  if (!hits.length) return raw;
  const category=raw.exact && hits.length===1 ? hits[0].card.category : raw.category;
  return {...raw,hits,category,blocked,dieselCode:diesel && raw.exact && hits.some(h=>combustionCode(h.card.id))};
}

function handoff(a,v,text,field) {
  return ['МоторПоиск · '+vehicleName(v),vehicleSpecs(v),
    text?'Жалоба — '+text:'',field?'Ввод мастера — '+field:'',
    a.mode==='review'?'Сначала сверить данные автомобиля и обращения.':
    a.mode==='diesel'?'Неровная работа дизеля. Код не указан.':
    a.coverage?'Запрос вне справочника.':
    a.exact?'Справка по введённым кодам. Причина требует проверки.':'Предположения по тексту. Коды не подтверждены.',
    a.reason,a.check,...(a.blocked||[]).map(b=>'Исключено '+b.id+' · '+b.why),
    ...a.hits.map(({card:c})=>c.id+' · '+c.title+'\n'+c.check)].filter(Boolean).join('\n');
}

if(typeof module!=='undefined') module.exports={applyVehicle,exclusion,vehicleSpecs,vehicleName,handoff,vehicleConflict};
