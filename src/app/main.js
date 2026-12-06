import '../ui/style.css';
import { go } from './router.js';
import { registerScreens } from '../ui/screens.js';

registerScreens();
go('menu');
