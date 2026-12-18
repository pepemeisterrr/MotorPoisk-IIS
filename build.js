'use strict';
const {read,readJSON,write,cards,rows} = require('./files');
const payload = {cards, train:rows('train'), vehicles:readJSON('data/vehicles.json'),
  engineSources:readJSON('data/engine-sources.json')};
const html = read('index.in.html')
  .replace('/*ENGINE*/', () => read('engine.js'))
  .replace('/*SERVICE*/', () => read('service.js'))
  .replace('/*CATALOG*/', () => read('catalog.js'))
  .replace('/*VEHICLE*/', () => read('vehicle.js'))
  .replace('/*PAYLOAD*/', () => JSON.stringify(payload).replaceAll('<','\\u003c'));
write('START.html',html);
