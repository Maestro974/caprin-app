const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function device(storage = new Map()) {
  const localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key)
  };
  const button = {setAttribute() {}};
  const context = vm.createContext({
    localStorage, structuredClone, navigator: { onLine: true }, window: {},
    document: { getElementById: () => button }, app: { refresh() {} },
    setTimeout() {}, clearTimeout() {}
  });
  for (const script of ['data.js', 'sync.js']) {
    vm.runInContext(fs.readFileSync(path.resolve(__dirname, '..', script), 'utf8'), context);
  }
  return vm.runInContext(`({data, Sync, localStorage, differences, reconcile, verifyBackup,
    day: n => toISODate(addDays(today(), n)), keys: Object.keys(COLLECTIONS)})`, context);
}
const goat = (id = 'a') => ({ id, name: id, birthDate: '2021-06-02', gender: 'F' });
const snap = (items, meta = {}) => ({ metadata: meta, exists: true, data: () => ({ items }) });

test('numéro modifiable sans changer les liens, archivage réversible et numéro réservé', () => {
  const { data, day } = device();
  data.addAnimal(goat());
  data.addHealthEvent({ animalId: 'a', date: day(0) });
  data.addAnimal({ ...goat('k'), motherId: 'a' });
  assert.ok(data.wouldCycle('a', ['k']));
  data.updateAnimal('a', { number: 'b' });
  assert.equal(data.getAnimal('a').number, 'b');
  assert.equal(data.getChildren('a').length, 1);
  data.recordExit('a', { reason: 'archive', date: day(0), price: null, notes: '' });
  assert.equal(data.getActiveAnimals().length, 1);
  assert.throws(() => data.addAnimal(goat('b')));
  assert.throws(() => data.addAnimal(goat('a')));
  data.cancelExit('a');
  assert.equal(data.getHealthByAnimal('a').length, 1);
  assert.equal(data.getActiveAnimals().length, 2);
});

test('traites distinctes, correction ciblée, précision et absence de doublons partiels', () => {
  const { data, day } = device();
  data.addAnimal(goat());
  data.addAnimal(goat('b'));
  const entry = {animalId:'a', quantity:1.125, date:day(0), time:'06:00'};
  const morning = data.addProduction(entry);
  data.addProductionBatch(day(0), [{...entry, quantity:2, time:'17:00'}]);
  assert.equal(data.getTotalProduction(), 3.125);
  assert.equal(data.getRecentEvents()[0].time, '17:00');
  assert.throws(() => data.addProductionBatch(day(0), [{...entry, animalId:'b'},entry]), /déjà/);
  assert.equal(data.production.length, 2);
  assert.throws(() => data.addProduction({...entry, date:day(1)}));
  data.updateProduction(morning.id, {quantity:1.5});
  assert.equal(data.getTotalProduction(), 3.5);
  data.production.push({id:'ancien', animalId:'a', quantity:1, date:day(0)});
  assert.equal(data.getTotalProduction(), 4.5);
  data.deleteProduction(morning.id);
  assert.equal(data.getTotalProduction(), 3);
});

test('un suivi vaccinal personnalisé ne se double pas d’un rappel annuel', () => {
  const {data,day} = device();
  data.addAnimal(goat());
  const h = data.addHealthEvent({animalId:'a',type:'vaccination',date:day(-2),nextDate:day(3)});
  assert.equal(data.getReminders().length,1);
  assert.equal(data.getReminders()[0].days,3);
  data.addHealthEvent({animalId:'a',type:'vaccination',date:day(0),followUpOf:h.id});
  assert.equal(data.getReminders().length,1);
  assert.equal(data.getReminders()[0].days,365);
});

test('saillies successives et diagnostic négatif puis positif, naissance unique', () => {
  const {data,day} = device();
  data.addAnimal(goat());
  const record = (type, n, result = null) => data.addReproductionEvent({femaleId:'a', type, date:day(n), result});
  const first = record('accouplement',-200);
  record('diagnostic-gestation',-165,'negative');
  assert.equal(data.getReminders().length,0);
  const second = record('accouplement',-151);
  assert.equal(data.getReminders().length,3);
  record('diagnostic-gestation',-116,'positive');
  assert.equal(data.getReminders().length,2);
  assert.ok(data.getReminders().some(r=>r.kind==='mise-bas' && r.urgency==='late'));
  const birth = record('mise-bas',0);
  assert.equal(data.matingFor(birth).id,second.id);
  assert.equal(data.cycleState(first),'negative');
  assert.equal(data.getReminders().length,0);
});

test('sauvegarde autonome avec photos et rappels, doublons et références vérifiés', () => {
  const {data,verifyBackup,day} = device();
  data.addAnimal(goat());
  data.dismissReminder('rappel');
  data.setPhoto('a','data:image/png;base64,QQ==');
  data.addWeight({animalId:'a',weight:40,date:day(0)});
  assert.ok(!data.getRationTotals().some(s=>s.id==='panacur'));
  assert.equal(data.getRation(data.animals[0]).weighedOn,day(0));
  const copy = data.exportData();
  verifyBackup(copy);
  assert.equal(copy.dismissedReminders[0],'rappel');
  assert.equal(copy.photos.length,1);
  assert.throws(() => verifyBackup({...copy,animals:[]}));
  assert.throws(() => verifyBackup({...copy,animals:copy.animals.concat(copy.animals)}));
  assert.equal(data.animals.length,1);
});

test('échec de stockage lors d’une action multiple : aucun ajout partiel', () => {
  const {data,localStorage,day} = device();
  const write = localStorage.setItem;
  localStorage.setItem = (key, val) => {
    if (key === 'weights' && val !== '[]') throw new Error('quota');
    write(key,val);
  };
  assert.throws(() => data.change(() => {
    data.addAnimal(goat());
    data.addWeight({animalId:'a',weight:40,date:day(0)});
  }), /quota/);
  assert.equal(data.weights.length,0);
  assert.equal(data.animals.length,0);
  assert.equal(localStorage.getItem('animals'),'[]');
});

test('deux appareils : fusion des lignes distinctes, conflit explicite sur une même ligne', () => {
  const {differences,reconcile} = device();
  const original = [goat(), goat('b')];
  const edits = differences(original, [{ ...goat(),name:'local' }, goat('b')]);
  const other = [goat(), {...goat('b'),name:'autre appareil'}];
  const merged = reconcile('animals',other,edits);
  assert.equal(merged[0].name,'local');
  assert.equal(merged[1].name,'autre appareil');
  assert.throws(()=>reconcile('animals',[{...goat(),name:'concurrent'}],edits), /concurrentes/);
  assert.throws(()=>reconcile('animals',[],edits), /concurrentes/);
  assert.deepEqual(reconcile('animals',merged,edits),merged);
  const milk = {id:'1',animalId:'a',date:'2025-01-03',time:'06:00',quantity:1};
  assert.throws(()=>reconcile('production',[milk],differences([], [{...milk,id:'2'}])),/concurrentes/);
});

test('aucune réinjection d’une ancienne fiche, copie récupérable et statut global', () => {
  const {Sync,data,keys,localStorage} = device();
  data.addAnimal(goat());
  Sync.applyRemote('animals',snap([], {fromCache:true}));
  assert.equal(data.animals.length,1);
  assert.notEqual(Sync.status,'synced');
  keys.forEach(key => Sync.applyRemote(key,snap([])));
  assert.equal(Sync.status,'synced');
  assert.equal(data.animals.length,0);
  assert.match(localStorage.getItem('caprin.beforeSync.animals'), /"id":"a"/);
  Sync.reportError('health',new Error('erreur'));
  Sync.applyRemote('animals',snap([]));
  assert.equal(Sync.status,'error');
  Sync.applyRemote('health',snap([],{hasPendingWrites:true}));
  assert.notEqual(Sync.status,'synced');
});

test('file durable : fermeture, refus partiel, nouvel essai et validation atomique', async () => {
  const storage = new Map();
  const {data, Sync, day} = device(storage);
  data.prepareSync = Sync.prepare.bind(Sync);
  data.change(() => {
    data.addAnimal(goat());
    data.addWeight({animalId:'a', date: day(0), weight:25});
  });
  const second = device(storage);
  const sync = second.Sync;
  assert.equal(sync.queue().length,1);
  sync.applyRemote('animals',snap([]));
  assert.equal(second.data.animals.length,1);
  sync.db = {runTransaction: async () => { throw new Error('refus'); }};
  await sync.flush();
  assert.equal(sync.status,'error');
  assert.equal(sync.queue().length,1);
  const writes = new Map();
  sync.errors.clear();
  sync.doc = key => key;
  sync.listen = key => sync.applyRemote(key,snap(writes.get(key)));
  sync.db.runTransaction = async work => work({
    get: key => snap(key === 'animals' ? [goat('b')] : []),
    set: (key,{items}) => writes.set(key,items)
  });
  await sync.flush();
  assert.equal(sync.queue().length,0);
  assert.equal(writes.get('animals').length,2);
  assert.equal(writes.get('weights').length,1);
});

test('un document manquant ne vide pas une catégorie locale déjà remplie', () => {
  const {Sync, data} = device();
  data.addAnimal(goat());
  assert.throws(() => Sync.applyRemote('animals', {exists:false,metadata:{}}), /absente/);
  assert.equal(data.animals.length, 1);
});

test('un stockage illisible est préservé et bloque les modifications', () => {
  const storage = new Map([['animals', 'ici une erreur']]);
  const {data} = device(storage);
  assert.throws(() => data.change(() => data.addAnimal(goat())), /illisible/);
  assert.equal(data.exportData().unreadable.animals,'ici une erreur');
  assert.equal(storage.get('animals'),'ici une erreur');
});
