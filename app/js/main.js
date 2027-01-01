// Entry point. P0 skeleton: shows a placeholder. P3 replaces this with the real screens.
import { fr, titleDate } from './fr.js';
import { today } from './core/dates.js';

const app = document.getElementById('app');
const box = document.createElement('main');
box.className = 'placeholder';
const h1 = document.createElement('h1');
h1.textContent = fr.appName;
const p = document.createElement('p');
p.textContent = titleDate(today());
box.append(h1, p);
app.replaceChildren(box);
