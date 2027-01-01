// The app's single instances: the Store (what the learner writes), the Library (what is built
// for them), the Syncer between this device and the gist and the PracticeClock that counts real
// practice time (app.js tells it which pages are practice pages). Pages import these; nothing else
// holds application state at module level.

import { Store } from './store.js?v=0167a0022a';
import { Library } from './library.js?v=0167a0022a';
import { Syncer } from './sync.js?v=0167a0022a';
import { PracticeClock } from './clock.js?v=0167a0022a';
import { busy } from './speech.js?v=0167a0022a';

export const store = new Store();
export const library = new Library(store);
export const syncer = new Syncer(store, library);
export const clock = new PracticeClock(store, { isPractice: () => false, busy });

store.onSave = () => syncer.schedule();
