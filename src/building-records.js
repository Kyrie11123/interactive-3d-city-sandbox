import {gunzipSync,strFromU8} from 'three/addons/libs/fflate.module.js';
import buildingBytes from './building-data.js';

export function readBuildingRecords(){
  const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(buildingBytes):
    Uint8Array.from(atob(buildingBytes),char=>char.charCodeAt(0));
  return JSON.parse(strFromU8(gunzipSync(bytes)));
}
