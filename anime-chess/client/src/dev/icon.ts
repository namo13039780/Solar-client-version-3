// Dev tool: renders the app-icon character portrait (open /icon.html).
import { portrait } from '../three/portrait.ts';
portrait('dragon_k', 'face', 512).then((u) => { const i = new Image(); i.id = 'out'; i.src = u; document.body.appendChild(i); });
