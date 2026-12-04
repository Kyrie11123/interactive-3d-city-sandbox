import * as T from 'three';
import {gunzipSync} from 'three/addons/libs/fflate.module.js';

export async function attachHorizon(geo,compressed,imageBase64){
  const record=JSON.parse(new TextDecoder().decode(gunzipSync(compressed)));
  const unpack=text=>Uint8Array.from(atob(text),c=>c.charCodeAt(0));
  const h=new Int16Array(unpack(record.heightDecimetres).buffer);
  const picture=new Image();picture.src='data:image/jpeg;base64,'+imageBase64;await picture.decode();
  const photo=new T.Texture(picture);photo.flipY=false;photo.colorSpace=T.SRGBColorSpace;
  photo.minFilter=T.LinearMipmapLinearFilter;photo.magFilter=T.LinearFilter;photo.generateMipmaps=true;photo.needsUpdate=true;
  const cover=new T.DataTexture(unpack(record.classes),record.nx,record.nz,T.RedFormat);cover.needsUpdate=true;
  const [x0,z0,x1,z1]=record.bounds;
  geo.horizon={bounds:record.bounds,heights:Float32Array.from(h,n=>n*.1),nx:record.nx,nz:record.nz,
    photo,cover,uvBounds:new T.Vector4(x0,z0,x1-x0,z1-z0)};
}

// The same optical response applies on both sides of the detailed-map boundary.
export const landLight=`
  float rand(vec2 a){return fract(sin(dot(a,vec2(127.1,311.7)))*43758.5453);}
  float noise2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(rand(i),rand(i+vec2(1,0)),f.x),mix(rand(i+vec2(0,1)),rand(i+1.),f.x),f.y);}
  vec3 litTerrain(vec3 p,vec3 n,vec3 real,float code,float green,float occlusion,float shade,float night,float clay){
    float sun=dot(normalize(n),normalize(vec3(-.62,.65,.44)));
    float forest=1.-step(.5,abs(code-10.)),built=1.-step(.5,abs(code-50.));
    float rough=noise2(p.xz*.046)*.7+noise2(p.xz*.012)*.3;
    float canopy=max(forest,green*.76),rise=smoothstep(30.,190.,p.y);
    vec3 woods=mix(vec3(.028,.082,.038),vec3(.112,.177,.070),rough*.72+.22*sun);
    vec3 base=mix(real*.81+vec3(.024,.027,.021),woods,canopy*.31);
    base=mix(base,vec3(.25,.237,.201),built*.16);
    float slopeLight=.80+.30*sun;
    vec3 day=base*slopeLight*(.86+.23*rough)*mix(.83,1.,occlusion)*shade;
    float hillside=rise*(.37+.63*canopy);
    float aspect=dot(normalize(n),normalize(vec3(-.63,.39,-.59)));
    float grazing=smoothstep(-.33,.82,aspect);
    day*=mix(1.,.59+.60*grazing,hillside);
    day+=hillside*(1.-grazing)*vec3(.003,.015,.019);
    float luma=dot(real,vec3(.22,.65,.13));
    vec3 noct=mix(vec3(.022,.031,.040),vec3(.008,.023,.019),canopy*.9)
      *(.65+min(luma,1.)*.97+rough*.2)*(.83+.28*sun);
    noct+=hillside*(.010+.025*grazing)*vec3(.46,.76,1.);
    vec3 c=mix(day,noct,night);
    c=mix(c,mix(vec3(.67,.68,.62),vec3(.11,.13,.14),night)*slopeLight,clay*.90);
    float haze=(1.-exp(-distance(cameraPosition,p)*(.000037+.000023*hillside)))*(.42+.29*rise);
    return mix(c,mix(vec3(.35,.46,.48),vec3(.029,.040,.063),night),haze);
  }`;
