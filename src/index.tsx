import { render } from 'preact';

import './style.scss';
import { PatternEngine } from './model/engine';
import { App } from './ui/app';

const patternEngine = new PatternEngine('render-view');
patternEngine.loadTools();
patternEngine.newDesignFile();
globalThis.patternEngine = patternEngine;

render(<App patternEngine={patternEngine} />, document.getElementById('app'));