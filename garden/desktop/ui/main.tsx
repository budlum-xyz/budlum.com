import '@fontsource/bricolage-grotesque/400.css';
import '@fontsource/bricolage-grotesque/500.css';
import '../../../src/look/look.css';
import '../../../src/look/parts.css';
import './window.css';
import { createRoot } from 'react-dom/client';
import { Window } from './Window.tsx';

createRoot(document.getElementById('root') as HTMLElement).render(<Window />);
