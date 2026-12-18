'use strict';
// Метки дополняют исходный текст одинаково при обучении и при поиске.
// К каким карточкам относится метка, определяет обучающая выборка.
function describe(text) {
  const s = text.toLowerCase().replaceAll('ё','е').replace(/[^а-яa-z0-9]+/g,' ').trim();
  const tags = [];
  const add = name => tags.push(name);
  const cylinder = /ц[иы]л|горш|свеч|катуш|пр[оа]пус[кч]|восплам|трои/.test(s);
  const cut = /отключ|отруб|запре|прекра|блокир|отсек/.test(s) && /цилинд|форсунк|впрыск|подач|горш/.test(s);
  if (cut) add('отключение');
  if (cylinder || /искр|тряс|колбас|неровн|подтраив|троен|misfire|перебо/.test(s)) add('пропуски');
  if (/расходом|дмрв|maf|датчик.*воздух|расход.*воздух|масс.*воздух/.test(s)) add('расходомер');
  if (/обедн|бедн|бедит|смес|подсос/.test(s) && !/богат/.test(s)) add('смесь');
  if (/над[д]?ув|турб|надув|недо[д]?ув|передув|буст|boost/.test(s)) add('наддув');
  if (/дтож|g62|датчик.*(темп|антифр| ож(?: |$))|температ.*датчик|минус 40/.test(s)) add('термодатчик');
  else if (/термост|остыв|прогре|греется|температур.*(мотор|двс|двиг|ож|антифр)|темп.*(двс|мотор)|систем.*охлажд/.test(s)) add('прогрев');
  if (/вентил|вентел|карлсон|обдув.*радиат/.test(s)) add('вентилятор');
  if (/помп|(?:^| )циркул|насос.*охлажд|(поток|гоня|ходи).*(жидк|ож|антифриз)|(жидк|ож|антифриз).*(поток|ходит|круг|гоня)/.test(s)) add('циркуляция');
  if (/лям[б]?д|кислород|зонд|лямб|ламбд/.test(s)) add('лямбда');
  else if (/катал|нейтрализ|(?:^| )кат(?: |$)/.test(s)) add('катализатор');
  if (/рецирк|(?:^| )егр|egr|огр.*газ/.test(s)) add('рециркуляция');
  if (/(?:^| )саж|dpf|дпф|фильтр частиц/.test(s)) add('сажевик');
  if (/рамп|рейк|n276|тнвд|((давл|датчи|сенсор|регул|клапан).*(топлив|бензин|соляр)|(топлив|бензин|соляр).*(давл|давит|сенсор|регул|датчи|клапан))/.test(s)) {
    add('топливо');
    if (/датчик|сенсор/.test(s)) add('сенсор');
    if (/клапан|регул|n276/.test(s)) add('регулятор');
  }
  if (/(тяг[аиу]|не тянет|потер.*мощност|не едет|плохо разгон)/.test(s)) add('тяга');
  const low = /низк|ниже|недо|мало|мал[ыое]|не хвата|не дует|не набир|пада|упал|паден|просе|не созд|слаб|меньше|заниж/.test(s);
  const high = /высок|выше|повыше|передув|превыш|завыш|избыт|больше|сильно над|верхне/.test(s);
  const numbers = [];
  const numbered = s.replace(/(\d|перв[а-я]*|втор[а-я]*|трет[а-я]*|четверт[а-я]*) и (?=(?:\d|перв|втор|трет|четверт))/, '$1 цилиндр ');
  if (cylinder) {
    const ordinals = ['перв|один','втор|два','трет|три','четверт|четыре','пят','шест','седьм','восьм'];
    ordinals.forEach((root,i) => {
      const term = '(?:'+(i+1)+'|(?:'+root+')[а-я]*)';
      const unit = '(?:цил|горш|свеч|катуш)[а-я]*';
      if (new RegExp('(?:^| )('+term+' (?:[ймя] |ом |ем |ый |ой )?'+unit+'|'+unit+' (?:номер |no |n )?'+term+')(?: |$)').test(numbered)
        || new RegExp('(?:пропуск|троит|воспламен)[а-я]*(?: зажигания)? (?:по |в )?'+term+'$').test(s))
        numbers.push(i+1);
    });
  }
  if (/цил[а-я]* (?:номер )?(?:9|1[0-9])(?: |$)|(?:^| )(?:9|1[0-9]) цил/.test(s)) numbers.push(9);
  const foreign = /тойот|тоет|toyota|nissan|нис[с]?ан|mazda|мазд|хонд|honda|киа|kia |bmw|бмв|лад[аы] |ваз |мерседес|mercedes|хендай|hyundai|форд|ford |рено |renault/.test(s);
  const other = /(?:^| )шин[аыуе]|колес|масл|рулев|дворник|шарово|подвеск|сцеплен|тормоз|кондиц|печк|климат|акпп|коробк|гур |фреон|омыват|салонн|дисках|аккумул|давлен.*в бак|уров.*топлив|компресси|наружн.*темпер|темпер.*наружн|темпер.*воздух|задн.*лямб|втор.*лямб|после катализ|богат.*смес|смес.*богат/.test(s);
  const denied = /нет пропуск|пропуск[а-я]* нет|не троит|без пропуск|не тряс|не было пропуск|исчезл[аи]? пропуск/.test(s);
  const serviceOnly = /сколько стоит|цен[ау] |купить|записа|стоимост|артикул|подберите/.test(s);
  const direction = low === high ? '' : low ? 'понижение' : 'повышение';
  const extra = (tags.includes('топливо') || tags.includes('наддув')) && direction ? [direction] : [];
  return {tags, numbers, direction, foreign, other, denied, serviceOnly,
    features:[...tags,...extra,...numbers.map(n=>'цилиндр'+n)]};
}

function createService(lib, cards, train) {
  const plain = lib.prepare(cards,train);
  const hybrid = lib.prepare(cards,train,text => [...lib.words(text),...describe(text).features]);
  const byId = new Map(cards.map(c=>[c.id,c]));
  const tagsByCard = new Map(cards.map(c=>[c.id, new Set()]));
  for (const r of train)
    for (const tag of describe(r.text).tags) tagsByCard.get(r.card).add(tag);

  // Известный код открывает карточку напрямую.
  function analyze(text, method='service', field='', trace) {
    if (trace) trace.used=false;
    const d = describe(text);
    const reject = (reason,mode='empty') => ({mode,reason,hits:[],tags:d.tags});
    if (method !== 'service') return plain.analyze(text,method,method==='base' ? 0 : 0.4);
    if (d.foreign) return reject('Справочник рассчитан на автомобили группы Volkswagen. Для другой марки проверьте документацию производителя.','outside');
    const inText = lib.codes(text), typed = lib.codes(field);
    const bad = field.toUpperCase().replaceAll('Р','P').split(/[\s,;/+]+/).filter(t=>t && !typed.includes(t));
    const malformed = (text.toUpperCase().replaceAll('Р','P').match(/[А-ЯЁA-Z0-9]+/g)||[])
      .some(t=>/^[PCBU][0-9]/.test(t) && !inText.includes(t));
    if (bad.length || (!typed.length && malformed))
      return reject('Проверьте запись кода. Нужна буква и четыре знака, например P0302. Несколько кодов разделите пробелом.','invalid');
    const requested = typed.length ? typed : inText;
    if (requested.length) {
      const hits = requested.filter(id=>byId.has(id)).map(id=>({card:byId.get(id)}));
      const unknown = requested.filter(id=>!byId.has(id));
      const warnings = [];
      const mismatch=typed.length>0 && inText.some(id=>!typed.includes(id));
      if (mismatch) warnings.push('В описании указаны другие коды. Показаны коды из поля сканера.');
      if (malformed) warnings.push('В описании есть неполная запись кода.');
      if (unknown.length) warnings.push('В справочнике отсутствуют '+unknown.join(', ')+'.');
      const cylinderConflict=d.numbers.length>0 && hits.some(h=>/^P030[1-4]$/.test(h.card.id) && !d.numbers.includes(+h.card.id[4]));
      if (cylinderConflict)
        warnings.push('Номер цилиндра в описании и код расходятся. Сверьте запись со сканером.');
      const pressureConflict=hits.some(({card})=>{
        const pair=d.tags.includes('наддув') && !d.tags.includes('топливо') ? ['P0299','P0234'] :
          d.tags.includes('топливо') && !d.tags.includes('наддув') ? ['P0087','P0088'] : [];
        return d.direction==='повышение' && card.id===pair[0] || d.direction==='понижение' && card.id===pair[1];
      });
      if (pressureConflict) warnings.push('Код и описание расходятся по направлению изменения давления. Сверьте показания.');
      if (d.denied) warnings.push('В описании есть отрицание симптома. Проверьте актуальность кода.');
      return {hits,mode:hits.length?'exact':'unknown',exact:true,reason:warnings.join(' '),
        conflict:mismatch || malformed || cylinderConflict || pressureConflict || d.denied,
        category:hits.length===1 ? hits[0].card.category : undefined};
    }
    if (!text.trim()) return reject('Введите жалобу или код из отчёта сканера.');
    if (d.denied) return reject('В тексте есть отрицание. Оставьте только симптомы, которые наблюдаются сейчас.');
    if (d.numbers.some(n=>n>4)) return reject('Для отдельных цилиндров в базе есть только номера 1–4. Проверьте код сканера.');
    if (d.other || d.serviceOnly || !d.tags.length) return reject('По описанию нельзя обоснованно выбрать одну из карточек двигателя. Уточните узел и условия появления ошибки.');
    const {hits:ranked,category} = hybrid.rank(text,'model',trace);
    const vague = d.tags.length===1 && d.tags.includes('тяга');
    if (vague) return reject('Причин потери тяги много. Уточните, когда она возникает, как работает двигатель и что показывает диагностика.');
    function fits(id) {
      if (!d.tags.some(t=>t!=='тяга' && tagsByCard.get(id).has(t))) return false;
      if (d.tags.includes('сенсор') && !tagsByCard.get(id).has('сенсор')) return false;
      if (d.tags.includes('регулятор') && !tagsByCard.get(id).has('регулятор')) return false;
      if (/^P030[1-4]$/.test(id)) return d.numbers.includes(+id[4]);
      if (id==='P0300' && d.numbers.length===1) return false;
      if (id==='P130A' && !d.tags.includes('отключение')) return false;
      if (d.direction==='повышение' && ['P0087','P0299'].includes(id)) return false;
      if (d.direction==='понижение' && ['P0088','P0234'].includes(id)) return false;
      return true;
    }
    const candidates = ranked.filter(h=>fits(h.card.id));
    const top = candidates[0]?.score || 0;
    if (top < 0.19) return reject('Совпадение слишком слабое. Добавьте наблюдение мастера или точную формулировку сканера.');
    const hits = candidates.filter(h=>h.score>=Math.max(0.19,top*0.55)).slice(0,3);
    if (trace) {
      trace.used=true;
      trace.words=lib.words(text);
      trace.features=d.features;
      trace.best=hits[0].card.id;
      trace.similarity=top;
      trace.minScore=Math.max(0.19,top*0.55);
    }
    const reasons = [];
    if (d.tags.includes('прогрев') && !/долго|не прогре|термост|остыв|пада|пониж|холодн/i.test(text))
      reasons.push('Уточните характер отклонения температуры и код ошибки.');
    if (d.numbers.length>1) reasons.push('Указано несколько цилиндров. Сверьте коды каждого из них.');
    if (d.tags.includes('пропуски') && !d.numbers.length && !d.tags.includes('отключение'))
      reasons.push('Пока неизвестно, в каком цилиндре есть пропуски. Уточните номер по счётчику пропусков, если он доступен.');
    if ((d.tags.includes('топливо') || d.tags.includes('наддув')) && !d.direction && !/датчик|клапан|сенсор|регулятор/i.test(text))
      reasons.push('Уточните, давление выше или ниже заданного.');
    if (category!==hits[0].card.category) reasons.push('Классификатор и поиск указывают на разные разделы.');
    if (!reasons.length && hits.length>1 && top-hits[1].score<0.10)
      reasons.push('У двух вариантов близкие оценки. Одного описания недостаточно, чтобы выбрать между ними.');
    if (!reasons.length && top<0.48) reasons.push('В обучающих примерах нет достаточно близкой формулировки.');
    return {hits,top,category,mode:reasons.length?'hint':'matches',reason:reasons.join(' '),tags:d.features};
  }
  return {analyze,features:{model:plain.size,service:hybrid.size}};
}
if (typeof module !== 'undefined') module.exports = {createService,describe};
