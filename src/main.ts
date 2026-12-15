import './styles.css';
import { statusLine } from './status';

const line = document.querySelector<HTMLElement>('.soon');
if (line) line.textContent = statusLine();
