import {flyways} from './flock-tracks.js';
import {renderFlocks} from './flock-renderer.js';

export function createCityFlocks(T,scene){return renderFlocks(T,scene,flyways);}
